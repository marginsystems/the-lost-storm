import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { picturePosition } from './pictures.ts';
import { readSummary } from './summary.ts';

void test('every gear base has inventory art', (): void => {
  for (const base of content.itemBases.values()) if (base.slot !== null) assert.notEqual(picturePosition(base), null, base.id);
});

void test('auction totals are independent of page size and invalid data is distinct from no sales', (): void => {
  const sale = { price: 125, rarity: 'rare', level: 10, soldAt: '2026-12-19T12:00:00Z' };
  const summary = { listed: 94, sales: [sale] };
  assert.deepEqual(readSummary(summary), summary);
  assert.deepEqual(readSummary({ listed: 0, sales: [] }), { listed: 0, sales: [] });
  assert.equal(readSummary({ sales: [] }), null);
  assert.equal(readSummary({ listed: -1, sales: [] }), null);
  assert.equal(readSummary({ listed: 1, sales: [{ ...sale, price: 0 }] }), null);
  assert.equal(readSummary({ listed: 1, sales: [{ ...sale, soldAt: 'bad' }] }), null);
});
