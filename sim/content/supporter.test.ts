import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readNeededTier, readSupporterMark, sameMark, SUPPORTER_PERKS, SUPPORTER_TIERS, tierReaches } from './supporter.ts';
import type { SupporterTier } from './supporter.ts';

void test('each tier includes every tier below it and no tier above it', (): void => {
  SUPPORTER_TIERS.forEach((tier: SupporterTier, rank: number): void => {
    SUPPORTER_TIERS.forEach((needed: SupporterTier, wanted: number): void => assert.equal(tierReaches(tier, needed), rank >= wanted));
    assert.equal(tierReaches(tier, null), true);
  });
  for (const needed of SUPPORTER_TIERS) assert.equal(tierReaches(null, needed), false);
  assert.equal(tierReaches(null, null), true);
  assert.equal(tierReaches('stormkeeper', SUPPORTER_PERKS.portal), true);
  assert.equal(tierReaches('stormkeeper', SUPPORTER_PERKS.aura), false);
});

void test('a mark from the network is read only with a known tier', (): void => {
  assert.deepEqual(readSupporterMark({ tier: 'warden', beta: true }), { tier: 'warden', beta: true });
  assert.deepEqual(readSupporterMark({ tier: 'wayfarer' }), { tier: 'wayfarer', beta: false });
  assert.deepEqual(readSupporterMark({ tier: 'wayfarer', beta: 'yes' }), { tier: 'wayfarer', beta: false });
  for (const bad of [null, undefined, 'warden', 3, [], {}, { tier: 'king' }]) assert.equal(readSupporterMark(bad), null);
});

void test('marks compare by tier and by the beta mark', (): void => {
  assert.equal(sameMark(null, null), true);
  assert.equal(sameMark({ tier: 'warden', beta: true }, { tier: 'warden', beta: true }), true);
  assert.equal(sameMark({ tier: 'warden', beta: true }, { tier: 'warden', beta: false }), false);
  assert.equal(sameMark({ tier: 'warden', beta: true }, null), false);
});

void test('a needed tier in the data is optional and must be a known one', (): void => {
  assert.equal(readNeededTier({}, 'supporter', 'test'), null);
  assert.equal(readNeededTier({ supporter: 'warden' }, 'supporter', 'test'), 'warden');
  assert.throws((): unknown => readNeededTier({ supporter: 'king' }, 'supporter', 'test'));
});
