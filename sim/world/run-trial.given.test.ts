import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ModPair, PackRankDef } from '../content/rank-types.ts';
import type { WardenKind } from '../content/run-table-types.ts';
import type { Content } from '../content/types.ts';
import { kill } from './combat.ts';
import type { RunPin } from './run-types.ts';
import { shapingOf } from './run-state.ts';
import { setOut } from './run-table.ts';
import type { MonsterState, World } from './types.ts';
import { wardenKind } from './warden-kind.ts';

const content: Content = loadContent();
const own: readonly ModPair[] = must(content.runTable.apart, 'pairs of the Descent');
const kinds: readonly WardenKind[] = must(content.runTable.wardens, 'warden kinds');
const promised: number = must(content.packRanks.ranks.find((rank: PackRankDef): boolean => rank.id === 'rare')?.leader, 'a leader').mods;
const ZONE: string = 'dam_of_hours';
const SEEDS: number = 3;

interface Met {
  readonly kind: WardenKind;
  readonly given: readonly string[];
  readonly mods: readonly string[];
}

function met(seed: number, depth: number, paid: readonly string[]): Met {
  const world: World = worldIn(content, content.world.town, seed);
  const pins: RunPin[] = paid.map((condition: string): RunPin => ({ condition, pick: null }));
  world.player.level = 80;
  world.player.gold = 1_000_000;
  world.player.waypoints.push(ZONE);
  world.run.bestDepth = depth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  setOut(world, { zone: ZONE, depth, pins });
  for (const enemy of world.monsters.slice()) {
    if (world.runTrial?.wardenId !== null) break;
    if (enemy.alive && enemy.def.boss === null) kill(world, enemy, { x: 0, z: 1 });
  }
  const warden: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.id === world.runTrial?.wardenId), 'warden');
  return { kind: must(wardenKind(content, { zone: ZONE, depth, pins }), 'a kind'), given: shapingOf(content, { zone: ZONE, depth, pins }).mods, mods: warden.def.mods };
}

function wardens(from: number, paid: readonly string[]): Met[] {
  return kinds.flatMap((_: WardenKind, step: number): Met[] => Array.from({ length: SEEDS }, (__: unknown, seed: number): Met => met(seed + 1, from + step, paid)));
}

void test('a Warden of every kind in a run with a paid Hulking has nothing beside it that the Descent keeps away, and is as strong as its rank', (): void => {
  for (const from of [10, 40, 50]) {
    const all: readonly Met[] = wardens(from, ['hulking']);
    assert.equal(new Set<string>(all.map((one: Met): string => one.kind.id)).size, kinds.length);
    for (const { kind, given, mods } of all) {
      const said: string = `${from} ${kind.id}: ${mods.join(' ')}`;
      assert.ok(mods.includes('hulking'), said);
      for (const pair of own) assert.ok(!pair.every((id: string): boolean => mods.includes(id)), said);
      assert.equal(mods.length, promised + given.length, said);
      for (const id of kind.without) assert.ok(given.includes(id) || !mods.includes(id), said);
    }
  }
});

void test('a Warden never holds storm and frost at once, also when its kind keeps the storm away', (): void => {
  for (const { mods } of wardens(10, ['hulking'])) for (const pair of content.packRanks.apart) assert.ok(!pair.every((id: string): boolean => mods.includes(id)), mods.join(' '));
});
