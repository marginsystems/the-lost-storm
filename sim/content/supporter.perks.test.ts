import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUPPORTER_PERKS, tierReaches } from './supporter.ts';

void test('all supporter tiers reach the Patrons Stone roll and Warden Patrons reach the gilded roll', (): void => {
  assert.equal(SUPPORTER_PERKS.roll, 'wayfarer');
  assert.equal(SUPPORTER_PERKS.gildedRoll, 'warden');
  assert.equal(tierReaches(null, SUPPORTER_PERKS.roll), false);
  assert.equal(tierReaches('wayfarer', SUPPORTER_PERKS.roll), true);
  assert.equal(tierReaches('stormkeeper', SUPPORTER_PERKS.roll), true);
  assert.equal(tierReaches('warden', SUPPORTER_PERKS.roll), true);
  assert.equal(tierReaches('wayfarer', SUPPORTER_PERKS.gildedRoll), false);
  assert.equal(tierReaches('stormkeeper', SUPPORTER_PERKS.gildedRoll), false);
  assert.equal(tierReaches('warden', SUPPORTER_PERKS.gildedRoll), true);
});
