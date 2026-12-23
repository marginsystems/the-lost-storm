import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LootShowing } from './loot-shown.ts';
import { LABEL_WAIT, labelRisen, labelTier, lootShown, pilesFold } from './loot-shown.ts';

const FAR_COMMON: LootShowing = { all: false, near: false, find: false, rank: 0, shownRank: 1, inView: true };

void test('a far common item has no name until the names are asked for', (): void => {
  assert.equal(lootShown(FAR_COMMON), false);
  assert.equal(lootShown({ ...FAR_COMMON, all: true }), true);
});

void test('showing every name only reaches items in view', (): void => {
  assert.equal(lootShown({ ...FAR_COMMON, all: true, inView: false }), false);
});

void test('a near common item shows its name without a key', (): void => {
  assert.equal(lootShown({ ...FAR_COMMON, near: true }), true);
});

void test('magic and better always show their names, with the key up or down', (): void => {
  for (const all of [false, true]) {
    for (const inView of [false, true]) {
      assert.equal(lootShown({ ...FAR_COMMON, rank: 1, all, inView }), true);
      assert.equal(lootShown({ ...FAR_COMMON, rank: 3, all, inView }), true);
    }
  }
});

void test('a name waits until the item has landed, and a find that was always lying there never waits', (): void => {
  assert.equal(labelRisen(0, false), false);
  assert.equal(labelRisen(LABEL_WAIT - 0.01, false), false);
  assert.equal(labelRisen(LABEL_WAIT, false), true);
  assert.equal(labelRisen(0, true), true);
});

void test('each step up in rarity has a stronger label, and anything past the last keeps the strongest', (): void => {
  assert.deepEqual([0, 1, 2, 3, 9].map(labelTier), ['plain', 'fine', 'great', 'mighty', 'mighty']);
  assert.equal(labelTier(-1), 'plain');
});

void test('a find always shows its name', (): void => {
  assert.equal(lootShown({ ...FAR_COMMON, find: true, inView: false }), true);
});

void test('piles fold only while the names are not all asked for', (): void => {
  assert.equal(pilesFold(false), true);
  assert.equal(pilesFold(true), false);
});
