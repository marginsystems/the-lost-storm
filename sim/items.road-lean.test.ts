import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { RoadLean } from './content/item-types.ts';
import { leanOf, roadAt } from './content/lean-rules.ts';
import type { Content, DropLean, RarityDef } from './content/types.ts';
import { generateAtLeast, generateItem, rarityRank, roadRarities } from './items.ts';
import { createRng } from './rng.ts';
import type { Rng } from './rng.ts';
import type { ItemInstance } from './world/types.ts';

const content: Content = loadContent();
const ROLLS: number = 4000;
const SECOND_CAVE: string = 'under_hall_2';

const lean: DropLean = must(leanOf(content, SECOND_CAVE), 'the cave lean');
const road: RoadLean = must(lean.road, 'the road lean');
const plain: Content = { ...content, leans: content.leans.map((entry: DropLean): DropLean => ({ ...entry, road: null })) };

function drops(source: Content, level: number): readonly ItemInstance[] {
  const rng: Rng = createRng(11);
  return Array.from({ length: ROLLS }, (_: unknown, uid: number): ItemInstance => must(generateItem(source, rng, uid, level, null, null, SECOND_CAVE), 'a drop'));
}

function share(items: readonly ItemInstance[], rarity: string): number {
  return items.filter((item: ItemInstance): boolean => item.rarity === rarity).length / items.length;
}

void test('on the way from level 14 to 19 a cave drop is a rare about one time in five, up from one in nine', (): void => {
  for (const level of [road.from, road.below - 1]) {
    assert.ok(share(drops(plain, level), road.floor) < 0.13, `level ${level}`);
    const now: number = share(drops(content, level), road.floor);
    assert.ok(now > 0.17 && now < 0.23, `level ${level}: ${now}`);
  }
});

void test('one level before the road lean and from the level it ends at, every drop is the same as without it', (): void => {
  for (const level of [road.from - 1, road.below, content.player.xp.maxLevel]) assert.deepEqual(drops(content, level), drops(plain, level), `level ${level}`);
});

void test('a drop that is rare at least, as a boss leaves it, is the same with and without the road lean', (): void => {
  for (let seed: number = 1; seed <= ROLLS / 4; seed += 1) {
    assert.deepEqual(generateAtLeast(content, createRng(seed), seed, road.from, null, road.floor, SECOND_CAVE), generateAtLeast(plain, createRng(seed), seed, road.from, null, road.floor, SECOND_CAVE), `seed ${seed}`);
  }
});

void test('a road lean weighs its rarity and the ones above it more, and leaves the lower ones and their order alone', (): void => {
  const weighed: readonly RarityDef[] = roadRarities(content, content.rarities, road);
  assert.deepEqual(weighed.map((rarity: RarityDef): string => rarity.id), content.rarities.map((rarity: RarityDef): string => rarity.id));
  weighed.forEach((rarity: RarityDef, index: number): void => {
    const before: RarityDef = must(content.rarities[index], 'rarity');
    assert.equal(rarity.weight, rarityRank(content, rarity.id) >= rarityRank(content, road.floor) ? before.weight * road.share : before.weight);
  });
  assert.equal(roadRarities(content, content.rarities, null), content.rarities);
  assert.equal(roadAt(null, road.from), null);
});
