import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, HeroDef, ItemBaseDef } from './content/types.ts';
import { heroRig } from './hero.ts';
import { emptyEquipment } from './items.ts';
import type { Picture } from './pictures.ts';
import { carriedPictures, dropPictures, goodsPictures, pictureOf } from './pictures.ts';
import type { ItemInstance } from './world/types.ts';

const content: Content = loadContent();
const mage: string = heroRig(content, 'woman');
const others: readonly string[] = content.player.heroes.map((hero: HeroDef): string => hero.rig).filter((rig: string): boolean => rig !== mage);

function item(base: string, uid: number = 1): ItemInstance {
  return { uid, base, rarity: 'common', level: 1, affixes: [], ledger: null };
}

function keys(pictures: readonly Picture[]): string[] {
  return pictures.map((picture: Picture): string => picture.key);
}

void test('asked for a hero in shared clothes, every item keeps the picture it has without a hero', (): void => {
  for (const rig of others) {
    for (const base of content.itemBases.values()) assert.deepEqual(pictureOf(content, item(base.id), rig), pictureOf(content, item(base.id)), `${base.id} for ${rig}`);
  }
});

void test('asked for the Mage, a garment is pictured from her own piece and everything else stays the same', (): void => {
  for (const base of content.itemBases.values()) {
    const piece: string | undefined = base.visual === null ? base.wearByRig?.get(mage)?.[0] : undefined;
    const expected: Picture | null = piece === undefined ? pictureOf(content, item(base.id)) : { key: `worn:mage/${piece}`, source: { kind: 'worn', piece, frame: 'mage' } };
    assert.deepEqual(pictureOf(content, item(base.id), mage), expected, base.id);
  }
});

void test('her pictures and the shared ones never share a key, so neither is shown for the other', (): void => {
  const garments: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base: ItemBaseDef): boolean => base.wearByRig?.has(mage) === true);
  const shared: Set<string> = new Set<string>(garments.map((base: ItemBaseDef): string => must(pictureOf(content, item(base.id)), base.id).key));
  const hers: Set<string> = new Set<string>(garments.map((base: ItemBaseDef): string => must(pictureOf(content, item(base.id), mage), base.id).key));
  assert.ok(hers.size > 0);
  for (const key of hers) assert.ok(!shared.has(key), key);
});

void test('what she carries, what can drop and what a trader sells are all asked for as hers', (): void => {
  const inventory: ItemInstance[] = [item('warden_jerkin', 1), item('hexwood_staff', 2), item('warden_jerkin', 3)];
  const jerkin: string = must(pictureOf(content, item('warden_jerkin'), mage), 'warden_jerkin').key;
  assert.deepEqual(keys(carriedPictures(content, { equipped: emptyEquipment(), inventory }, mage)), [jerkin, 'field_hex_staff']);
  const drops: readonly string[] = keys(dropPictures(content, mage));
  assert.equal(new Set<string>(drops).size, drops.length);
  assert.ok(drops.includes(jerkin));
  assert.ok(!drops.includes('worn:warden_jerkin'));
  assert.deepEqual(goodsPictures(content, mage), goodsPictures(content));
});
