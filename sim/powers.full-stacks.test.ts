import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../test/arena-support.ts';
import { must } from '../test/support.ts';
import type { ItemSlot, SkillDef } from './content/types.ts';
import { generateItem } from './items.ts';
import { firePowers } from './powers.ts';
import { createRng } from './rng.ts';
import { refreshPlayer } from './world/character.ts';
import { learn } from './world/learn.ts';
import { stepWorld } from './world/step.ts';
import type { BuffState, MonsterState, PlayerState, World, WorldEvent } from './world/types.ts';

const DT: number = 1 / 60;
const STACKS: number = 10;
const CROWD: number = 24;
const TOUGH: number = 1e6;

const cleave: SkillDef = must(ARENA_CONTENT.skills.get('cleave'), 'cleave');

function wear(world: World, slot: ItemSlot, base: string): void {
  world.player.equipped[slot] = must(generateItem(ARENA_CONTENT, createRng(world.nextItemUid), world.nextItemUid, 40, base, null), base);
  world.nextItemUid += 1;
}

function spinner(): World {
  const world: World = arena(3, ARENA_CONTENT);
  world.player.level = 60;
  wear(world, 'weapon', 'the_millwheel');
  wear(world, 'hands', 'grinders_bracers');
  wear(world, 'feet', 'millrun_boots');
  learn(world, 'cleave');
  world.player.bar[0] = 'cleave';
  refreshPlayer(world);
  world.events = [];
  return world;
}

function surround(world: World): void {
  for (let index: number = 0; index < CROWD; index += 1) {
    const angle: number = (index / CROWD) * Math.PI * 2;
    const monster: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x + Math.cos(angle) * 1.6, z: ARENA_CENTRE.z + Math.sin(angle) * 1.6 });
    monster.life = TOUGH;
    monster.maxLife = TOUGH;
  }
}

function spin(world: World, seconds: number, down: boolean = true): WorldEvent[] {
  const events: WorldEvent[] = [];
  const player: PlayerState = world.player;
  for (let step: number = 0; step < Math.round(seconds / DT); step += 1) {
    player.life = player.maxLife;
    player.mana = player.stats.maxMana;
    const idle: boolean = player.action === null || player.action.phase === 'recovery';
    events.push(...stepWorld(world, down && idle ? [{ type: 'skill', slot: 0, aim: { x: ARENA_CENTRE.x + 1, z: ARENA_CENTRE.z }, targetId: null }, { type: 'hold', slot: 0, down: true }] : [{ type: 'hold', slot: 0, down }], DT));
  }
  return events;
}

function count(events: readonly WorldEvent[], type: WorldEvent['type']): number {
  return events.filter((event: WorldEvent): boolean => event.type === type).length;
}

void test('a hit that only renews a full stack reports no change, and still renews its time', (): void => {
  const world: World = spinner();
  const target: MonsterState = place(world, 'test_shambler', ARENA_CENTRE);
  const hit = (): boolean => firePowers(world, world.player, { on: 'hit', skill: cleave, target, at: target.pos });
  for (let landed: number = 1; landed <= STACKS; landed += 1) assert.equal(hit(), true, `hit ${landed}`);
  const held: BuffState = must(world.player.powers.buffs[0], 'buff');
  held.timeLeft = 0.5;
  assert.equal(hit(), false);
  assert.equal(held.stacks, STACKS);
  assert.ok(held.timeLeft > 0.5);
});

void test('a held Millwheel stops working out the hero again once its stacks are full, and the stats it leaves are the right ones', (): void => {
  const world: World = spinner();
  surround(world);
  spin(world, 1);
  const held: PlayerState['stats'] = world.player.stats;
  const events: WorldEvent[] = spin(world, 3);
  assert.ok(count(events, 'damage') > CROWD * 5, 'the wheel keeps striking the crowd');
  assert.ok(world.player.powers.buffs.length >= 3, 'the stacks are held');
  assert.equal(count(events, 'powers_changed'), 0);
  assert.equal(count(events, 'character_changed'), 0);
  assert.equal(world.player.stats, held);
  refreshPlayer(world);
  assert.deepEqual(world.player.stats, held);
});

void test('stacks that run out work the hero out again and tell only of a passing change', (): void => {
  const world: World = spinner();
  surround(world);
  spin(world, 1);
  const quick: number = world.player.stats.attackSpeed;
  world.monsters = [];
  const events: WorldEvent[] = spin(world, 4, false);
  assert.deepEqual(world.player.powers.buffs, []);
  assert.ok(world.player.stats.attackSpeed < quick);
  const passing: WorldEvent[] = events.filter((event: WorldEvent): boolean => event.type === 'powers_changed');
  assert.ok(passing.length > 0);
  assert.ok(passing.every((event: WorldEvent): boolean => event.type === 'powers_changed' && event.hero === world.player.id));
  assert.equal(count(events, 'character_changed'), 0);
});
