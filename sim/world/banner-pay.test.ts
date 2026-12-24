import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { BannerWage, RunReward } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { readSave, toSave } from '../save.ts';
import { bannerPay, bannersPaid } from './banner-pay.ts';
import { kill } from './combat.ts';
import { createWorld } from './create.ts';
import { floorOf, PATH } from './descent-path.ts';
import type { Floor, Fork } from './descent-path.ts';
import { runReward, setupReward } from './run-state.ts';
import { setOut } from './run-table.ts';
import { stepDescent } from './run-trial.ts';
import type { RunSetup } from './run-types.ts';
import type { GroundItem, MonsterState, World } from './types.ts';

const content: Content = loadContent();
const ZONE: string = 'dam_of_hours';

function trip(seed: number = 9): World {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = 80;
  world.player.waypoints.push(ZONE);
  world.run.bestDepth = 8;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: ZONE, depth: 8, pins: [], route: { seed: 0, choices: [] } });
  return world;
}

function setupOf(world: World): RunSetup {
  return must(world.run.active, 'run');
}

function forksOf(world: World): readonly Fork[] {
  const floor: Floor = must(floorOf(world.zone), 'floor');
  return floor.forks;
}

function cross(world: World, fork: Fork, red: boolean): void {
  world.player.pos = { x: red === fork.redLeft ? fork.left : fork.right, z: fork.cut };
  stepDescent(world);
}

function paid(world: World): BannerWage {
  return bannersPaid(content, world.zone, setupOf(world));
}

function dropsOf(world: World, monster: MonsterState): number {
  const before: number = world.ground.length;
  kill(world, { ...monster, def: { ...monster.def, loot: { ...monster.def.loot, itemChance: 0 } } }, { x: 0, z: 1 });
  return world.ground.slice(before).filter((drop: GroundItem): boolean => drop.content.kind === 'item').length;
}

function findRanked(world: World, leader: boolean): MonsterState {
  return must(world.monsters.find((monster: MonsterState): boolean => monster.alive && monster.def.rank?.leader === leader), 'ranked');
}

void test('every power a red banner can give the Warden pays items or gold', (): void => {
  for (const power of PATH.powers) {
    const pay: BannerWage = bannerPay(content, power);
    assert.ok((pay.leaderItems > 0) !== (pay.gold > 0), power);
  }
  assert.deepEqual(bannerPay(content, 'hulking'), { gold: 0, leaderItems: 0 });
});

void test('a red banner pays from its fork on, each for its own power, and a blue one pays nothing', (): void => {
  const world: World = trip();
  const base: RunReward = setupReward(content, setupOf(world));
  let sum: BannerWage = { gold: 0, leaderItems: 0 };
  for (const [index, fork] of forksOf(world).entries()) {
    assert.deepEqual(paid(world), sum);
    assert.deepEqual(runReward(world), { ...base, gold: base.gold + sum.gold });
    const red: boolean = index !== 1;
    cross(world, fork, red);
    const pay: BannerWage = bannerPay(content, fork.power);
    if (red) sum = { gold: sum.gold + pay.gold, leaderItems: sum.leaderItems + pay.leaderItems };
  }
  assert.ok(sum.gold + sum.leaderItems > 0);
  assert.deepEqual(paid(world), sum);
  assert.deepEqual(runReward(world), { ...base, gold: base.gold + sum.gold });
});

void test('a leader drops the items of the red banners taken before it falls, and its followers drop none', (): void => {
  for (const red of [true, false]) {
    const world: World = trip();
    for (const fork of forksOf(world)) cross(world, fork, red);
    const extra: number = paid(world).leaderItems;
    assert.equal(extra > 0, red);
    const leader: MonsterState = findRanked(world, true);
    assert.equal(dropsOf(world, leader), must(leader.def.rank, 'rank').items + extra);
    assert.equal(dropsOf(world, findRanked(world, false)), 0);
  }
});

void test('a saved run keeps its choices and their pay', (): void => {
  const world: World = trip();
  for (const fork of forksOf(world)) cross(world, fork, true);
  const save = must(readSave(content, JSON.parse(JSON.stringify(toSave(world)))), 'save');
  const copy: World = createWorld(content, { save, seed: 3, opening: false });
  assert.equal(copy.zone.id, ZONE);
  assert.deepEqual(setupOf(copy).route?.choices, [true, true, true]);
  assert.deepEqual(paid(copy), paid(world));
  assert.deepEqual(runReward(copy), runReward(world));
});

void test('content with no banner table pays as it did before', (): void => {
  const world: World = trip();
  const { banners: _banners, ...table } = content.runTable;
  for (const fork of forksOf(world)) cross(world, fork, true);
  assert.deepEqual(bannersPaid({ ...content, runTable: table }, world.zone, setupOf(world)), { gold: 0, leaderItems: 0 });
});
