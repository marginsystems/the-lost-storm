import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { PackRankDef, RankModChoice } from '../content/rank-types.ts';
import type { Content, MonsterDef } from '../content/types.ts';
import { createRng } from '../rng.ts';
import { modAvailable, rankPack, toughestLife } from './ranks.ts';

const content: Content = loadContent();
const DEEP: number = 20;
const ROLLS: number = 300;
const pool: readonly RankModChoice[] = content.packRanks.pool;
const rare: PackRankDef = rank('rare');
const magic: PackRankDef = rank('magic');
const firstRare: number = must(rare.chance, 'a rare pack has a chance').from;
const echo: MonsterDef = must(content.monsters.get('unfinished_borrower'), 'a heavy Echo');
const taker: MonsterDef = must(content.monsters.get('unfinished_taker'), 'a light Echo');

function rank(id: string): PackRankDef {
  return must(content.packRanks.ranks.find((each: PackRankDef): boolean => each.id === id), id);
}

function met(level: number, bases: readonly MonsterDef[]): ReadonlySet<string> {
  return new Set<string>(pool.filter((entry: RankModChoice): boolean => modAvailable(entry, true, level, toughestLife(bases))).map((entry: RankModChoice): string => entry.mod));
}

function fresh(level: number, bases: readonly MonsterDef[]): readonly string[] {
  const before: ReadonlySet<string> = met(level - 1, bases);
  return [...met(level, bases)].filter((id: string): boolean => !before.has(id));
}

void test('from the first rare packs on, a level brings at most two new modifiers, never the whole list at once', (): void => {
  for (const bases of [[taker, taker], [taker, echo]]) {
    for (let level: number = firstRare; level <= DEEP; level += 1) assert.ok(fresh(level, bases).length <= 2, `level ${level}: ${fresh(level, bases).join(' ')}`);
  }
});

void test('the hardest hits come last: a heavy monster is not Brutal while its kind is only just Hulking', (): void => {
  const brutal: RankModChoice = must(pool.find((entry: RankModChoice): boolean => entry.mod === 'brutal'), 'brutal');
  const hulking: RankModChoice = must(pool.find((entry: RankModChoice): boolean => entry.mod === 'hulking'), 'hulking');
  assert.ok(must(brutal.heavy, 'a rule for heavy bodies').from > must(hulking.heavy, 'a rule for heavy bodies').from);
  for (let level: number = firstRare; level < must(brutal.heavy, 'a rule for heavy bodies').from; level += 1) {
    for (let seed: number = 1; seed <= ROLLS / 5; seed += 1) {
      for (const def of rankPack(content, createRng(seed), seed % 2 === 0 ? magic : rare, [taker, echo, taker], level)) assert.ok(!def.mods.includes('brutal'), `seed ${seed} at level ${level}`);
    }
  }
});

void test('by level twenty every modifier can be met, on heavy monsters too', (): void => {
  for (const bases of [[taker], [echo]]) assert.deepEqual([...met(DEEP, bases)].toSorted(), pool.map((entry: RankModChoice): string => entry.mod).toSorted());
});

void test('a rare pack keeps its count of modifiers while the list is still short', (): void => {
  for (const bases of [[taker, taker, taker], [taker, echo, taker]]) {
    for (let level: number = firstRare; level <= DEEP; level += 1) {
      for (let seed: number = 1; seed <= ROLLS / 5; seed += 1) {
        const pack: readonly MonsterDef[] = rankPack(content, createRng(seed), rare, bases, level);
        for (const def of pack) assert.ok(def.mods.length >= rare.members.mods, `level ${level}, seed ${seed}: ${def.mods.join(' ')}`);
      }
    }
  }
});
