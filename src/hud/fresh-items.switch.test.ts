import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyEquipment } from '../../sim/items.ts';
import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import { createFreshItems } from './fresh-items.ts';
import type { FreshItems } from './fresh-items.ts';

type Carried = Pick<PlayerState, 'inventory' | 'equipped'>;

function item(uid: number): ItemInstance {
  return { uid, base: 'mudcaked_boots', rarity: 'common', level: 1, affixes: [], ledger: null };
}

void test('another character\'s bag is not new after the switch, and what they pick up next is', (): void => {
  let player: Carried = { inventory: [item(1), null], equipped: emptyEquipment() };
  const fresh: FreshItems = createFreshItems((): Carried => player);
  player = { inventory: [item(11), null], equipped: { ...emptyEquipment(), feet: item(12) } };
  fresh.settle();
  player.inventory[1] = item(13);
  assert.deepEqual([11, 12, 13].map((uid: number): boolean => fresh.has(uid)), [false, false, true]);
});
