import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import type { PublicSale } from '../backend/auction-api.ts';
import { filteredSales } from './sales.ts';

function sale(base: string, price: number, rarity: string): PublicSale {
  return {
    id: String(price), seller: null, buyer: null, you: null, price, soldAt: '2026-12-19T12:00:00Z',
    item: { id: String(price), base, rarity, level: 1, affixes: [] },
  };
}

void test('sale filters combine and price sorting leaves the feed order intact', (): void => {
  const recent: PublicSale = sale('rusted_blade', 40, 'rare');
  const older: PublicSale = sale('rusted_blade', 15, 'rare');
  const sales: PublicSale[] = [recent, older, sale('circlet', 10, 'rare'), sale('rusted_blade', 3, 'common')];
  assert.deepEqual(filteredSales(content, sales, { base: null, slot: 'weapon', rarity: 'rare', maxPrice: 40, sort: 'price' }), [older, recent]);
  assert.deepEqual(filteredSales(content, sales, { base: 'rusted_blade', slot: null, rarity: 'rare', maxPrice: null, sort: 'newest' }), [recent, older]);
  assert.deepEqual(filteredSales(content, sales, { base: 'rusted_blade', slot: null, rarity: 'rare', maxPrice: 14, sort: 'newest' }), []);
});
