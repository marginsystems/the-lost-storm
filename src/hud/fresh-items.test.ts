import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyEquipment } from '../../sim/items.ts';
import type { ItemInstance, PlayerState } from '../../sim/world/types.ts';
import { createFreshItems } from './fresh-items.ts';
import type { FreshItems } from './fresh-items.ts';

function item(uid: number): ItemInstance {
  return { uid, base: 'mudcaked_boots', rarity: 'common', level: 1, affixes: [], ledger: null };
}

void test('only what was picked up since the bag was last looked at is new', (): void => {
  const player: Pick<PlayerState, 'inventory' | 'equipped'> = { inventory: [item(1), null, null], equipped: { ...emptyEquipment(), feet: item(2) } };
  const fresh: FreshItems = createFreshItems((): Pick<PlayerState, 'inventory' | 'equipped'> => player);
  player.inventory[1] = item(3);
  player.inventory[2] = item(4);
  assert.deepEqual([1, 2, 3, 4].map((uid: number): boolean => fresh.has(uid)), [false, false, true, true]);
  fresh.see(3);
  assert.equal(fresh.has(3), false);
  assert.equal(fresh.has(4), true);
  fresh.settle();
  assert.equal(fresh.has(4), false);
});

void test('gear taken off and put back in the bag is not new', (): void => {
  const boots: ItemInstance = item(2);
  const player: Pick<PlayerState, 'inventory' | 'equipped'> = { inventory: [null], equipped: { ...emptyEquipment(), feet: boots } };
  const fresh: FreshItems = createFreshItems((): Pick<PlayerState, 'inventory' | 'equipped'> => player);
  player.equipped.feet = null;
  player.inventory[0] = boots;
  assert.equal(fresh.has(boots.uid), false);
});
