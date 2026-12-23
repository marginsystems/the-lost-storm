import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyEquipment } from '../../sim/items.ts';
import type { Equipment, ItemInstance } from '../../sim/world/types.ts';
import type { WornPiece, WornWatch } from './worn-light.ts';
import { createWornWatch } from './worn-light.ts';

function boots(uid: number, base: string = 'mudcaked_boots'): ItemInstance {
  return { uid, base, rarity: 'magic', level: 1, affixes: [], ledger: null };
}

function wearing(feet: ItemInstance | null): Equipment {
  return { ...emptyEquipment(), feet };
}

const slots = (pieces: readonly WornPiece[]): readonly string[] => pieces.map((piece: WornPiece): string => `${piece.slot} ${piece.item.uid}`);

void test('the light waits for the frame the new piece is really drawn on the hero', (): void => {
  const watch: WornWatch = createWornWatch(wearing(null));
  const worn: Equipment = wearing(boots(1));
  assert.deepEqual(slots(watch.step(worn, wearing(null))), []);
  assert.deepEqual(slots(watch.step(worn, worn)), ['feet 1']);
  assert.deepEqual(slots(watch.step(worn, worn)), []);
});

void test('a better copy of the same boots still answers, and taking gear off does not', (): void => {
  const watch: WornWatch = createWornWatch(wearing(boots(1)));
  assert.deepEqual(slots(watch.step(wearing(boots(2)), wearing(boots(1)))), ['feet 2']);
  assert.deepEqual(slots(watch.step(wearing(null), wearing(null))), []);
});

void test('what the hero already wore when the game loaded gives no light', (): void => {
  const worn: Equipment = wearing(boots(7));
  assert.deepEqual(slots(createWornWatch(worn).step(worn, worn)), []);
});
