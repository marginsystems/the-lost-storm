import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, damageTo, dummy, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { SummonDelivery } from '../content/minion-types.ts';
import type { SkillDef } from '../content/types.ts';
import { offenceOf } from './combat.ts';
import type { MinionState } from './minion-types.ts';
import { callMinions, minionShown } from './minions.ts';
import { joinParty } from './party-join.ts';
import type { PlayerState, World, WorldEvent } from './types.ts';

const CALL: number = 0;

function caller(): World {
  return shapeArena(['echo_company']);
}

function calling(world: World): SkillDef {
  return must(world.player.skills[CALL], 'Shadow Call');
}

function summonOf(skill: SkillDef): SummonDelivery {
  if (skill.delivery.type !== 'summon') throw new Error(`${skill.id} calls no minions`);
  return skill.delivery;
}

function call(world: World): WorldEvent[] {
  world.player.cooldowns = {};
  world.player.mana = world.player.stats.maxMana;
  const before: number = world.minions.length;
  const events: WorldEvent[] = cast(world, CALL, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === before; waited += SHAPE_DT) events.push(...run(world, SHAPE_DT));
  return events;
}

function standing(world: World): MinionState[] {
  return world.minions.filter((minion: MinionState): boolean => minion.timeLeft > 0);
}

function count(events: readonly WorldEvent[], type: WorldEvent['type']): number {
  return events.filter((event: WorldEvent): boolean => event.type === type).length;
}

void test('Shadow Call raises its shades around the hero, and they hunt a foe in sight and strike it', (): void => {
  const world: World = caller();
  const target = dummy(world, offset(6, 0));
  const risen: WorldEvent[] = call(world);
  assert.equal(world.minions.length, summonOf(calling(world)).count);
  assert.equal(count(risen, 'minion_rise'), summonOf(calling(world)).count);
  const events: WorldEvent[] = run(world, 3);
  assert.ok(count(events, 'minion_strike') >= summonOf(calling(world)).count);
  assert.ok(damageTo(events, target.id).length >= summonOf(calling(world)).count);
  assert.ok(world.minions.every((minion: MinionState): boolean => minion.targetId === target.id));
});

void test('a kill by a shade and its experience belong to the hero who called it', (): void => {
  const world: World = caller();
  const target = dummy(world, offset(6, 0));
  target.life = 1;
  call(world);
  const events: WorldEvent[] = run(world, 3);
  assert.equal(target.alive, false);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'xp' && event.hero === world.player.id && event.amount > 0));
  assert.equal(world.player.kills, 1);
});

void test('shades stand for their lifetime, then fade out and leave the world', (): void => {
  const world: World = caller();
  const delivery: SummonDelivery = summonOf(calling(world));
  call(world);
  run(world, delivery.lifetime - 0.3);
  assert.equal(standing(world).length, delivery.count);
  assert.ok(world.minions.every((minion: MinionState): boolean => minionShown(minion) === 1));
  const fading: WorldEvent[] = run(world, 0.5);
  assert.equal(count(fading, 'minion_fade'), delivery.count);
  assert.equal(world.minions.length, delivery.count);
  assert.ok(world.minions.every((minion: MinionState): boolean => minionShown(minion) < 1));
  run(world, must(world.minions[0], 'a fading shade').def.fade);
  assert.deepEqual(world.minions, []);
});

void test('a call past the limit sends the oldest shades back first', (): void => {
  const world: World = shapeArena(['risen_shade']);
  const skill = world.player.skills[0];
  if (skill?.delivery.type !== 'summon') throw new Error('expected a triggered summon');
  const delivery = { ...skill.delivery, count: 3 };
  world.player.skills[0] = { ...skill, delivery };
  call(world);
  const first: ReadonlySet<number> = new Set<number>(world.minions.map((minion: MinionState): number => minion.id));
  run(world, 1);
  call(world);
  run(world, 1);
  const third: WorldEvent[] = call(world);
  assert.equal(standing(world).length, delivery.limit);
  const sent: readonly number[] = third.flatMap((event: WorldEvent): number[] => (event.type === 'minion_fade' ? [event.minionId] : []));
  assert.equal(sent.length, 3 * delivery.count - delivery.limit);
  assert.ok(sent.every((id: number): boolean => first.has(id)));
});

void test('shades fade with the hero who called them', (): void => {
  const world: World = caller();
  call(world);
  world.player.alive = false;
  const events: WorldEvent[] = run(world, SHAPE_DT * 2);
  assert.deepEqual(standing(world), []);
  assert.equal(count(events, 'minion_fade'), summonOf(calling(world)).count);
});

void test('in a party, shades called by another hero follow and fight for that hero', (): void => {
  const world: World = caller();
  const friend: PlayerState = joinParty(world, null, offset(-6, 0));
  const target = dummy(world, offset(-6, 5));
  target.life = 1;
  const skill: SkillDef = calling(world);
  callMinions(world, offenceOf(friend), skill, summonOf(skill), friend.pos);
  assert.ok(world.minions.every((minion: MinionState): boolean => minion.ownerId === friend.id));
  run(world, 3);
  assert.equal(target.alive, false);
  assert.equal(friend.kills, 1);
  assert.equal(world.player.kills, 0);
});
