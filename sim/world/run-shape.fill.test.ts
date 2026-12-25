import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ModPair, PackRankDef } from '../content/rank-types.ts';
import type { DepthLaw } from '../content/run-table-types.ts';
import type { Content, MonsterDef } from '../content/types.ts';
import { createRng } from '../rng.ts';
import { modsNamed } from './elites.ts';
import { keptApart, rankPack } from './ranks.ts';
import { rankContent } from './run-shape.ts';
import type { RunShaping } from './run-state.ts';
import { shapingOf } from './run-state.ts';

const content: Content = loadContent();
const own: readonly ModPair[] = must(content.runTable.apart, 'pairs of the Descent');
const laws: readonly DepthLaw[] = must(content.runTable.laws, 'laws');
const ranked: readonly PackRankDef[] = content.packRanks.ranks.filter((rank: PackRankDef): boolean => rank.chance !== null);
const rare: PackRankDef = must(ranked.find((rank: PackRankDef): boolean => rank.leader !== null), 'a rank with a leader');
const base: MonsterDef = must(content.monsters.get('timekeeper_rank'), 'monster');
const powers: readonly string[] = content.runTable.conditions.flatMap((condition): string[] => (condition.shape.mods.length > 0 ? [condition.id] : []));
const DEPTHS: readonly number[] = [1, ...laws.map((law: DepthLaw): number => law.from)];
const ROLLS: number = 60;

function shapingAt(depth: number, paid: readonly string[]): RunShaping {
  return shapingOf(content, { zone: 'under_hall', depth, pins: paid.map((condition: string) => ({ condition, pick: null })) });
}

function packsAt(depth: number, paid: readonly string[], rank: PackRankDef): MonsterDef[] {
  const shaping: RunShaping = shapingAt(depth, paid);
  return Array.from({ length: ROLLS }, (_: unknown, seed: number): MonsterDef[] => rankPack(rankContent(content, shaping), createRng(seed + 1), rank, [base, base, base], 80, modsNamed(content.monsterMods, shaping.mods))).flat();
}

function promised(def: MonsterDef, rank: PackRankDef): number {
  return def.rank?.leader === true ? (rank.leader?.mods ?? 0) : rank.members.mods;
}

function matched(pairs: readonly ModPair[], ids: readonly string[]): boolean {
  return pairs.some(([first, second]: ModPair): boolean => ids.includes(first) && ids.includes(second));
}

void test('a pack of a run with one paid power has every power its rank promises, and never a pair that no pack may hold', (): void => {
  for (const depth of DEPTHS) {
    for (const paid of powers) {
      const held: readonly string[] = shapingAt(depth, [paid]).mods;
      const clash: boolean = matched(content.packRanks.apart, held);
      for (const rank of ranked) {
        for (const def of packsAt(depth, [paid], rank)) {
          assert.equal(def.mods.length, promised(def, rank), `${depth} ${paid}: ${def.mods.join(' ')}`);
          assert.ok(clash || !matched(content.packRanks.apart, [...held, ...def.mods]), `${depth} ${paid}: ${def.mods.join(' ')}`);
        }
      }
    }
  }
});

void test('a pack that two paid powers leave little room for is filled to its rank', (): void => {
  for (const paid of [['warded', 'stormlit'], ['warded', 'rimebound'], ['warded', 'smouldering']]) {
    for (const def of packsAt(10, paid, rare)) assert.equal(def.mods.length, promised(def, rare), `${paid.join(' ')}: ${def.mods.join(' ')}`);
  }
});

void test('a power the Descent keeps away from a paid one joins only when no other is left', (): void => {
  const hulking: readonly MonsterDef[] = packsAt(1, ['hulking'], rare);
  assert.ok(hulking.every((def: MonsterDef): boolean => !matched(own, ['hulking', ...def.mods])));
  const strict: readonly ModPair[] = [...content.packRanks.apart, ...own];
  const held: readonly string[] = shapingAt(10, ['warded']).mods;
  const filled: readonly MonsterDef[] = packsAt(10, ['warded'], rare).filter((def: MonsterDef): boolean => def.rank?.leader !== true && matched(own, [...held, ...def.mods]));
  assert.ok(filled.length > 0);
  for (const def of filled) {
    const kept: readonly string[] = [...held, ...def.mods.filter((id: string): boolean => !matched(own, [...held, id]))];
    const left = content.packRanks.pool.filter((entry): boolean => !entry.leader && kept.every((id: string): boolean => id !== entry.mod && !keptApart(strict, id, entry.mod)));
    assert.deepEqual(left, [], def.mods.join(' '));
  }
});
