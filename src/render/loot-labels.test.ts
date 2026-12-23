import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { GroundItem, ItemInstance } from '../../sim/world/types.ts';
import { LOOT_LABELS, labelLift } from './loot-labels.ts';

const content: Content = loadContent();
const { labelLift: lit, plainLift: plain, findLift: find, itemLift: item }: Readonly<Record<'labelLift' | 'plainLift' | 'findLift' | 'itemLift', number>> = LOOT_LABELS;

function drop(rarity: string, story: string | null): GroundItem {
  const made: ItemInstance = { uid: 1, base: 'rusted_blade', rarity, level: 1, affixes: [], ledger: null };
  return { id: 1, pos: { x: 0, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item: made }, age: 0, kept: false, find: story };
}

void test('the name of a plain drop hangs close over it, a lit one leaves room for its light', (): void => {
  assert.equal(labelLift(content, drop('common', null)), plain);
  assert.equal(labelLift(content, drop('magic', null)), lit);
  assert.equal(labelLift(content, drop('rare', null)), lit);
  assert.ok(plain < lit && plain > item);
});

void test('a story find keeps its own height whatever its rarity', (): void => {
  assert.equal(labelLift(content, drop('common', 'any')), find);
});
