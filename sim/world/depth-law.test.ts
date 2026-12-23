import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { DepthLaw } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { readSave, toSave } from '../save.ts';
import { kill } from './combat.ts';
import { createWorld } from './create.ts';
import { heldByLaw, lawAt } from './depth-law.ts';
import { depthPressure, depthReward, setupReward, shapingOf } from './run-state.ts';
import type { RunShaping } from './run-state.ts';
import { setOut } from './run-table.ts';
import type { RunSetup } from './run-types.ts';
import type { GroundItem, MonsterState, World } from './types.ts';

const content: Content = loadContent();
const ZONE: string = 'dam_of_hours';
const laws: readonly DepthLaw[] = content.runTable.laws ?? [];

function atTable(seed: number = 9): World {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = 80;
  world.player.gold = 10_000_000;
  world.player.waypoints.push(ZONE);
  world.run.bestDepth = content.runTable.depths.max;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

function setOutAt(depth: number, seed: number = 9): World {
  const world: World = atTable(seed);
  setOut(world, { zone: ZONE, depth, pins: [] });
  return world;
}

function crowd(depth: number): number {
  return [1, 2, 3].reduce((sum: number, seed: number): number => sum + setOutAt(depth, seed).monsters.length, 0);
}

function wardenOf(world: World): MonsterState {
  for (const monster of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (monster.alive) kill(world, monster, { x: 0, z: 1 });
  }
  return must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'warden');
}

void test('there is no law above depth 10, then a new one that pays more every ten depths', (): void => {
  for (let depth: number = 1; depth < 10; depth += 1) assert.equal(lawAt(content, depth), null);
  assert.equal(laws.length, 9);
  for (let depth: number = 10; depth <= content.runTable.depths.max; depth += 1) {
    assert.equal(lawAt(content, depth)?.id, laws[Math.min(laws.length, Math.floor(depth / 10)) - 1]?.id);
  }
});

void test('a law shapes the floor and leaves the pressure of the depth as it was', (): void => {
  for (const law of laws) {
    const shaping: RunShaping = shapingOf(content, { zone: ZONE, depth: law.from, pins: [] });
    const pressure = depthPressure(content.runTable.depths, law.from);
    assert.deepEqual(shaping.mods, law.shape.mods);
    assert.deepEqual(shaping.rise, law.shape.rise);
    assert.equal(shaping.grow, law.shape.grow);
    assert.equal(shaping.life, pressure.life);
    assert.equal(shaping.damage, pressure.damage);
    assert.equal(shaping.rankChance, pressure.rankChance + law.shape.rankChance);
  }
});

void test('a law adds to the gold, the items and the experience of its depth, never to the rarity the server checks', (): void => {
  for (const law of laws) {
    const depth = depthReward(content.runTable.depths, law.from);
    const total = setupReward(content, { zone: ZONE, depth: law.from, pins: [] });
    assert.deepEqual(total, { xp: depth.xp + law.reward.xp, gold: depth.gold + law.reward.gold, items: depth.items + law.reward.items, rarity: depth.rarity });
  }
});

void test('every monster of a floor and its Warden carry the modifier of the law', (): void => {
  const world: World = setOutAt(12);
  const foes: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.def.boss === null && monster.summonerId === null);
  assert.ok(foes.length > 0);
  assert.ok(foes.every((monster: MonsterState): boolean => monster.def.mods.includes('volatile')));
  assert.ok(wardenOf(world).def.mods.includes('volatile'));
});

void test('a floor under the law of larger packs holds about half as many monsters again', (): void => {
  const ratio: number = crowd(30) / crowd(9);
  assert.ok(ratio > 1.3 && ratio < 1.7, `${ratio}`);
});

void test('the Warden and every pack leader drop their two items and the items of the law, and no other monster does', (): void => {
  for (const depth of [9, 12, 35, 95]) {
    const extra: number = lawAt(content, depth)?.leaderItems ?? 0;
    const world: World = setOutAt(depth);
    const ranked: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.def.rank !== null);
    const leaders: MonsterState[] = ranked.filter((monster: MonsterState): boolean => monster.def.rank?.leader === true);
    assert.ok(leaders.length > 0 && leaders.length < ranked.length);
    for (const monster of ranked) assert.equal(monster.def.rank?.items, monster.def.rank?.leader === true ? 2 + extra : 0);
    const warden: MonsterState = wardenOf(world);
    assert.equal(warden.def.rank?.items, 2 + extra);
    const before: number = world.ground.length;
    kill(world, warden, { x: 0, z: 1 });
    const led: GroundItem[] = world.ground.slice(before).filter((drop: GroundItem): boolean => drop.content.kind === 'item' && drop.content.item.rarity !== 'common');
    assert.ok(led.length >= 2 + extra, `${depth}: ${led.length}`);
  }
});

void test('a condition the law already holds, or one that cannot stand beside it, is held at that depth only', (): void => {
  assert.equal(heldByLaw(content, 'volatile', 12)?.id, 'short_fuse');
  assert.equal(heldByLaw(content, 'swift', 45)?.id, 'burning_road');
  assert.equal(heldByLaw(content, 'volatile', 9), null);
  assert.equal(heldByLaw(content, 'crowded', 35), null);
});

void test('setting out with a condition the law holds leaves it out and takes no gold for it', (): void => {
  const world: World = atTable();
  const gold: number = world.player.gold;
  setOut(world, { zone: ZONE, depth: 12, pins: [{ condition: 'volatile', pick: null }] });
  assert.deepEqual(world.run.active, { zone: ZONE, depth: 12, pins: [] });
  assert.equal(world.player.gold, gold);
  const above: World = atTable();
  setOut(above, { zone: ZONE, depth: 9, pins: [{ condition: 'volatile', pick: null }] });
  assert.equal(above.run.active?.pins.length, 1);
  assert.ok(above.player.gold < gold);
});

void test('a run saved before there were laws still loads with every pin it had', (): void => {
  const world: World = setOutAt(12);
  const older: RunSetup = { zone: ZONE, depth: 12, pins: [{ condition: 'volatile', pick: null }] };
  world.run.active = older;
  world.run.last = older;
  const save = must(readSave(content, JSON.parse(JSON.stringify(toSave(world)))), 'save');
  const loaded: World = createWorld(content, { seed: 3, save });
  assert.deepEqual(loaded.run.active, older);
  assert.deepEqual(shapingOf(content, must(loaded.run.active, 'run')).mods, ['volatile']);
});
