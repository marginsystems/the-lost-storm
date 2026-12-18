import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dummy, offset, run, SHAPE_DT, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { AreaDelivery, ChannelPress } from '../content/shape-types.ts';
import type { SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { areaReach, stokeShare } from './areas.ts';
import { stepWorld } from './step.ts';
import type { AreaState, MonsterState, World, WorldEvent } from './types.ts';

const PRESSED: SkillDef = shapeSkill('inferno');
const PRESSED_AREA: AreaDelivery = must(PRESSED.delivery.type === 'area' ? PRESSED.delivery : undefined, 'area');
const PRESS: ChannelPress = { type: 'channel', interval: 0.5, max: 120, move: 0.45, strafe: true, passThrough: false, hint: null };
const HELD: AreaDelivery = { ...PRESSED_AREA, duration: 120, stoke: { perPulse: 0.12, max: 1.2, grow: 0.75 }, hold: { release: 'inferno_flare', least: 0.4 } };
const INFERNO: SkillDef = { ...PRESSED, id: 'held_inferno', manaCost: 4, cooldown: 0, category: 'channel', press: PRESS, delivery: HELD };
const STOKE = must(HELD.stoke ?? undefined, 'stoke');
const FULL: number = (STOKE.max / STOKE.perPulse) * HELD.pulse;
const FLARE: SkillDef = shapeSkill(must(HELD.hold?.release ?? undefined, 'release'));

function holder(): World {
  const world: World = shapeArena(['inferno']);
  world.player.skills = [INFERNO];
  world.player.stats = { ...world.player.stats, maxMana: 1000, manaRegen: 0 };
  world.player.mana = 1000;
  return world;
}

function press(world: World): WorldEvent[] {
  return stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }], SHAPE_DT);
}

function letGo(world: World, seconds: number): WorldEvent[] {
  return [...stepWorld(world, [{ type: 'hold', slot: 0, down: false }], SHAPE_DT), ...run(world, seconds)];
}

function infernos(world: World): AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.skill.id === INFERNO.id);
}

function flares(events: readonly WorldEvent[]): Extract<WorldEvent, { type: 'skill_impact' }>[] {
  return events.filter((event: WorldEvent): event is Extract<WorldEvent, { type: 'skill_impact' }> => event.type === 'skill_impact' && event.skill.id === HELD.hold?.release);
}

void test('a held area is a channel that keeps one fire around its caster, grows hotter and wider, and flares on release', (): void => {
  assert.equal(INFERNO.press?.type, 'channel');
  assert.equal(HELD.anchor, 'caster');
  assert.ok(STOKE.grow > 0 && HELD.hold !== undefined && HELD.hold.release !== null);
  assert.ok(INFERNO.knockback > 0 && INFERNO.stagger > 0 && INFERNO.shake > 0 && INFERNO.hitStop > 0);
});

void test('holding opens one fire that follows the hero and reaches its widest once it is fully hot', (): void => {
  const world: World = holder();
  press(world);
  run(world, 0.5);
  const first: AreaState = must(infernos(world)[0], 'the fire');
  assert.equal(infernos(world).length, 1);
  const early: number = areaReach(first, HELD);
  assert.ok(early < HELD.radius * (1 + STOKE.grow), `${early}`);
  run(world, FULL);
  assert.equal(infernos(world).length, 1);
  assert.equal(infernos(world)[0], first);
  assert.ok(Math.abs(stokeShare(HELD, first.pulses) - 1) < 1e-9);
  assert.ok(Math.abs(areaReach(first, HELD) - HELD.radius * (1 + STOKE.grow)) < 1e-9);
  assert.ok(distance(first.pos, world.player.pos) < 1e-9);
});

void test('the fire strikes harder once it is hot than when it catches', (): void => {
  const world: World = holder();
  world.player.stats = { ...world.player.stats, damageMin: 100, damageMax: 100, critChance: 0 };
  const foe: MonsterState = dummy(world, offset(1.5, 0));
  press(world);
  run(world, INFERNO.windup + 0.05);
  const catching: number = foe.maxLife - foe.life;
  run(world, FULL);
  foe.life = foe.maxLife;
  run(world, HELD.pulse * 0.99);
  const hot: number = foe.maxLife - foe.life;
  assert.ok(catching > 0, 'the opening pulse hit');
  assert.ok(hot > catching * 1.6, `${hot} against ${catching}`);
});

void test('holding spends mana every interval, and the hero walks slowly while it burns', (): void => {
  const world: World = holder();
  press(world);
  run(world, 0.3);
  const before: number = world.player.mana;
  const from: Vec2 = { x: world.player.pos.x, z: world.player.pos.z };
  run(world, 2, [{ type: 'move', held: true, dest: offset(-6, 0) }]);
  assert.ok(before - world.player.mana >= INFERNO.manaCost * 3, `${before - world.player.mana}`);
  const walked: number = distance(from, world.player.pos);
  assert.ok(walked > 0.5, `${walked}`);
  assert.ok(walked < world.player.stats.moveSpeed * 2 * 0.6, `${walked}`);
  assert.equal(infernos(world).length, 1);
});

void test('letting go of a hot fire puts it out and flares it outward once, as wide as the fire had grown', (): void => {
  const hot: World = holder();
  dummy(hot, offset(3.5, 0));
  press(hot);
  run(hot, FULL + 0.2);
  const hotFlares = flares(letGo(hot, 0.3));
  assert.equal(hotFlares.length, 1);
  assert.equal(infernos(hot).length, 0);
  const wide = must(hotFlares[0], 'hot flare').skill;
  assert.ok(wide.delivery.type === 'nova' && FLARE.delivery.type === 'nova');
  assert.ok(Math.abs(wide.delivery.radius - FLARE.delivery.radius * (1 + STOKE.grow)) < 1e-6, `${wide.delivery.radius}`);
  assert.ok(must(hotFlares[0], 'hot flare').hits > 0, 'the flare reached past the fire it started from');
});

void test('a tap or a hold too short to catch ends the fire without a flare', (): void => {
  const world: World = holder();
  press(world);
  run(world, 0.1);
  const events: WorldEvent[] = letGo(world, 0.6);
  assert.equal(flares(events).length, 0);
  assert.equal(infernos(world).length, 0);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'area' && event.stage === 'end' && event.area.skill.id === INFERNO.id));
});

void test('running out of mana ends the hold and the fire with it', (): void => {
  const world: World = holder();
  press(world);
  run(world, 0.2);
  world.player.mana = 0;
  run(world, 1);
  assert.equal(world.player.action, null);
  assert.equal(infernos(world).length, 0);
});
