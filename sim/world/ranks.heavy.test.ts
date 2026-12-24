import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { HeavyRule, PackRankDef, RankModChoice } from '../content/rank-types.ts';
import type { Content, MonsterDef, ZonePack } from '../content/types.ts';
import { createRng } from '../rng.ts';
import { modAvailable, rankPack, toughestLife } from './ranks.ts';

const content: Content = loadContent();
const HULKING: string = 'hulking';
const FIRST_CAVE: string = 'under_hall';
const ROLLS: number = 200;

const magic: PackRankDef = must(content.packRanks.ranks.find((rank: PackRankDef): boolean => rank.id === 'magic'), 'magic');
const choice: RankModChoice = must(content.packRanks.pool.find((entry: RankModChoice): boolean => entry.mod === HULKING), HULKING);
const rule: HeavyRule = must(choice.heavy, 'the rule for heavy monsters');

function membersOf(pack: ZonePack): readonly MonsterDef[] {
  return pack.members.flatMap((member): MonsterDef[] => Array.from({ length: member.count }, (): MonsterDef => must(content.monsters.get(member.monster), member.monster)));
}

function hulkingShare(bases: readonly MonsterDef[], level: number): number {
  let hulking: number = 0;
  for (let seed: number = 1; seed <= ROLLS; seed += 1) {
    if (rankPack(content, createRng(seed), magic, bases, level).some((def: MonsterDef): boolean => def.mods.includes(HULKING))) hulking += 1;
  }
  return hulking / ROLLS;
}

void test('no pack of the first cave with a heavy monster is Hulking, and lighter packs still are', (): void => {
  const zone = must(content.zones.get(FIRST_CAVE), FIRST_CAVE);
  const packs: readonly (readonly MonsterDef[])[] = zone.packs.map(membersOf);
  const heavy: readonly (readonly MonsterDef[])[] = packs.filter((bases: readonly MonsterDef[]): boolean => toughestLife(bases) >= rule.life);
  const light: readonly MonsterDef[] = must(packs.find((bases: readonly MonsterDef[]): boolean => toughestLife(bases) < rule.life), 'a light pack');
  assert.ok(heavy.length > 0);
  for (const bases of heavy) assert.equal(hulkingShare(bases, zone.levelUpTo), 0, bases.map((base: MonsterDef): string => base.id).join(' '));
  assert.ok(hulkingShare(light, zone.levelUpTo) > 0.2);
});

void test('a heavy monster may be Hulking again from the level the rule names', (): void => {
  assert.equal(modAvailable(choice, false, rule.from - 1, rule.life), false);
  assert.equal(modAvailable(choice, false, rule.from, rule.life), true);
  assert.equal(modAvailable(choice, false, rule.from - 1, rule.life - 1), true);
  assert.equal(modAvailable(choice, false, rule.from - 1), true);
});

void test('one heavy member keeps the whole pack from being Hulking, since a pack shares its modifiers', (): void => {
  const echo: MonsterDef = must(content.monsters.get('unfinished_borrower'), 'the heavy Echo');
  const taker: MonsterDef = must(content.monsters.get('unfinished_taker'), 'a light Echo');
  assert.ok(echo.life >= rule.life && taker.life < rule.life);
  assert.equal(hulkingShare([taker, echo, taker], rule.from - 1), 0);
  assert.ok(hulkingShare([taker, taker, taker], rule.from - 1) > 0.2);
});
