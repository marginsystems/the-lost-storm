import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ModPair, PackRankDef, PackRanks } from '../content/rank-types.ts';
import type { DepthLaw } from '../content/run-table-types.ts';
import type { Content, MonsterDef } from '../content/types.ts';
import { createRng } from '../rng.ts';
import { modsNamed } from './elites.ts';
import { keptApart, rankPack } from './ranks.ts';
import { rankContent } from './run-shape.ts';
import type { RunShaping } from './run-state.ts';
import { shapingOf } from './run-state.ts';
import { setOut } from './run-table.ts';
import type { World } from './types.ts';

const content: Content = loadContent();
const own: readonly ModPair[] = must(content.runTable.apart, 'pairs of the Descent');
const laws: readonly DepthLaw[] = must(content.runTable.laws, 'laws');
const ranked: readonly PackRankDef[] = content.packRanks.ranks.filter((rank: PackRankDef): boolean => rank.chance !== null);
const base: MonsterDef = must(content.monsters.get('timekeeper_rank'), 'monster');
const ZONE: string = 'under_hall';
const ROLLS: number = 300;

function shapingAt(depth: number): RunShaping {
  return shapingOf(content, { zone: ZONE, depth, pins: [] });
}

function packAt(from: Content, rank: PackRankDef, shaping: RunShaping | null, seed: number): MonsterDef[] {
  return rankPack(from, createRng(seed), rank, [base, base, base], 80, modsNamed(content.monsterMods, shaping?.mods ?? []));
}

function deadly(def: MonsterDef): boolean {
  return own.some(([first, second]: ModPair): boolean => def.mods.includes(first) && def.mods.includes(second));
}

void test('no pack of the Descent holds two powers its table keeps apart, and each still has every power of its rank', (): void => {
  for (const depth of [1, ...laws.map((law: DepthLaw): number => law.from)]) {
    const shaping: RunShaping = shapingAt(depth);
    const from: Content = rankContent(content, shaping);
    for (const rank of ranked) {
      for (let seed: number = 1; seed <= ROLLS; seed += 1) {
        const pack: MonsterDef[] = packAt(from, rank, shaping, seed);
        for (const def of pack) {
          assert.ok(!deadly(def), `${depth} ${def.mods.join(' ')}`);
          const lead: number = def.rank?.leader === true ? (rank.leader?.mods ?? 0) : rank.members.mods;
          assert.equal(def.mods.length, lead, `${depth} ${def.mods.join(' ')}`);
        }
      }
    }
  }
});

void test('a pack outside a run still rolls any pair the campaign allows', (): void => {
  assert.equal(rankContent(content, null), content);
  const held: number = ranked.reduce((sum: number, rank: PackRankDef): number => sum + Array.from({ length: ROLLS }, (_: unknown, seed: number): MonsterDef[] => packAt(rankContent(content, null), rank, null, seed + 1)).filter((pack: MonsterDef[]): boolean => pack.some(deadly)).length, 0);
  assert.ok(held > 0);
});

void test('the packs that stand on a floor of the Descent keep the pairs apart', (): void => {
  for (const depth of [30, 45, 50]) {
    for (const seed of [1, 2, 3]) {
      const world: World = worldIn(content, content.world.town, seed);
      world.player.level = 80;
      world.player.waypoints.push(ZONE);
      world.run.bestDepth = depth;
      world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
      setOut(world, { zone: ZONE, depth, pins: [], route: { seed: 0, choices: [] } });
      assert.equal(world.zone.id, ZONE);
      assert.ok(world.monsters.some((monster): boolean => monster.def.mods.length > 1));
      for (const monster of world.monsters) assert.ok(!deadly(monster.def), monster.def.mods.join(' '));
    }
  }
});

void test('the pairs of the Descent add to the pairs of every pack and replace none', (): void => {
  const ranks: PackRanks = rankContent(content, shapingAt(50)).packRanks;
  assert.equal(ranks.apart, content.packRanks.apart);
  const joined: readonly ModPair[] = must(ranks.apartFirst?.[0], 'the pairs tried first');
  for (const [first, second] of [...content.packRanks.apart, ...own]) assert.ok(keptApart(joined, first, second));
  for (const [first, second] of own) assert.ok(!keptApart(content.packRanks.apart, first, second));
});
