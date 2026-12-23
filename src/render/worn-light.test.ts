import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyEquipment } from '../../sim/items.ts';
import { toSave } from '../../sim/save.ts';
import type { SaveData } from '../../sim/save.ts';
import { adoptWorld } from '../../sim/world/adopt.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { Equipment, ItemInstance, World } from '../../sim/world/types.ts';
import { saveContent } from '../../test/save-support.ts';
import type { WornPiece, WornWatch } from './worn-light.ts';
import { createWornWatch } from './worn-light.ts';

function boots(uid: number, base: string = 'mudcaked_boots'): ItemInstance {
  return { uid, base, rarity: 'magic', level: 1, affixes: [], ledger: null };
}

function wearing(feet: ItemInstance | null): Equipment {
  return { ...emptyEquipment(), feet };
}

const feetOf = (world: World): string | null => world.player.equipped.feet?.base ?? null;

const slots = (pieces: readonly WornPiece[]): readonly string[] => pieces.map((piece: WornPiece): string => `${piece.slot} ${piece.item.uid}`);

void test('the light waits for the frame the new piece is really drawn on the hero', (): void => {
  const worn: Equipment = wearing(null);
  const watch: WornWatch = createWornWatch(worn);
  worn.feet = boots(1);
  assert.deepEqual(slots(watch.step(worn, wearing(null), null)), []);
  assert.deepEqual(slots(watch.step(worn, worn, null)), ['feet 1']);
  assert.deepEqual(slots(watch.step(worn, worn, null)), []);
});

void test('a better copy of the same boots still answers, and taking gear off does not', (): void => {
  const worn: Equipment = wearing(boots(1));
  const watch: WornWatch = createWornWatch(worn);
  worn.feet = boots(2);
  assert.deepEqual(slots(watch.step(worn, wearing(boots(1)), null)), ['feet 2']);
  worn.feet = null;
  assert.deepEqual(slots(watch.step(worn, wearing(null), null)), []);
});

void test('what the hero already wore when the game loaded gives no light', (): void => {
  const worn: Equipment = wearing(boots(7));
  assert.deepEqual(slots(createWornWatch(worn).step(worn, worn, null)), []);
});

void test('switching to another character gives no light, and that character\'s next piece does', (): void => {
  const world: World = createWorld(saveContent, { seed: 1, save: null });
  world.player.equipped.feet = boots(3);
  const save: SaveData = toSave(world);
  world.player.equipped.feet = null;
  const watch: WornWatch = createWornWatch(world.player.equipped);
  adoptWorld(world, { seed: 2, save });
  assert.equal(feetOf(world), 'mudcaked_boots');
  assert.deepEqual(slots(watch.step(world.player.equipped, world.player.equipped, world.setAside)), []);
  world.player.equipped.feet = boots(900);
  assert.deepEqual(slots(watch.step(world.player.equipped, world.player.equipped, world.setAside)), ['feet 900']);
});

void test('a duel\'s borrowed gear gives no light when it goes on or comes off', (): void => {
  const worn: Equipment = wearing(boots(1));
  const watch: WornWatch = createWornWatch(worn);
  const own: Equipment = { ...worn };
  worn.feet = boots(50);
  assert.deepEqual(slots(watch.step(worn, worn, own)), []);
  worn.feet = own.feet;
  assert.deepEqual(slots(watch.step(worn, worn, null)), []);
});
