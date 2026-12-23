import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem, WorldEvent } from '../../sim/world/types.ts';
import { takenItems } from './pickup-flight.ts';

const ITEM: GroundItem = { id: 1, pos: { x: 2, z: 3 }, from: { x: 0, z: 0 }, content: { kind: 'item', item: { uid: 5, base: 'hand_crossbow', rarity: 'magic', level: 1, affixes: [], ledger: null } }, age: 2, kept: false, find: null };
const GOLD: GroundItem = { ...ITEM, id: 2, content: { kind: 'gold', amount: 9 } };

void test('only an item this hero took flies to the bag, never gold or what a companion took', (): void => {
  const events: readonly WorldEvent[] = [
    { type: 'pickup', hero: 7, ground: ITEM },
    { type: 'pickup', hero: 7, ground: GOLD },
    { type: 'pickup', hero: 8, ground: ITEM },
  ];
  assert.deepEqual(takenItems(events, 7).map((taken): number => taken.ground.id), [1]);
});
