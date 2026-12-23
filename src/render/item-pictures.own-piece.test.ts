import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { emptyEquipment } from '../../sim/items.ts';
import { carriedPictures } from '../../sim/pictures.ts';
import type { Picture } from '../../sim/pictures.ts';
import type { CharacterNeeds } from '../../sim/wear.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { ItemPictures } from './item-pictures.ts';
import { createItemPictures } from './item-pictures.ts';

const loaded: Content = loadContent();
const uncut: ItemBaseDef = { ...must(loaded.itemBases.get('warden_boots'), 'warden_boots'), id: 'uncut_boots', wearByRig: new Map<string, readonly string[]>() };
const content: Content = { ...loaded, itemBases: new Map<string, ItemBaseDef>([...loaded.itemBases, [uncut.id, uncut]]) };
const man: string = heroRig(content, 'man');
const mage: string = heroRig(content, 'woman');
const sharedBoots: string = must(uncut.wear[0], uncut.id);
const jerkin: string = must(content.itemBases.get('warden_jerkin')?.wearByRig?.get(mage)?.[0], 'warden_jerkin');

interface Bench {
  readonly pictures: ItemPictures;
  readonly paints: string[];
  readonly loads: string[];
  rig: string;
}

function item(base: string, uid: number): ItemInstance {
  return { uid, base, rarity: 'common', level: 1, affixes: [], ledger: null };
}

function bench(rig: string): Bench {
  const paints: string[] = [];
  const loads: string[] = [];
  const made: Bench = {
    paints,
    loads,
    rig,
    pictures: createItemPictures({
      content,
      studio: {
        paint: (frame: string, pictures: readonly Picture[]): Promise<ReadonlyMap<string, string>> => {
          paints.push(`${frame}: ${pictures.map((picture: Picture): string => picture.key).join(' ')}`);
          return Promise.resolve(new Map<string, string>(pictures.map((picture: Picture): [string, string] => [picture.key, `image of ${picture.key} on ${frame}`])));
        },
      },
      load: (needs: CharacterNeeds): Promise<void> => {
        loads.push(...needs.wearables);
        return Promise.resolve();
      },
      rig: (): string => made.rig,
      schedule: (task: () => void): void => task(),
      busy: (): boolean => false,
      painted: (): void => undefined,
      failed: (error: unknown): void => assert.fail(String(error)),
    }),
  };
  return made;
}

void test('the picture asked for ahead is the one her bag shows, from her own piece on her own body', async (): Promise<void> => {
  const made: Bench = bench(mage);
  made.pictures.want(carriedPictures(content, { equipped: emptyEquipment(), inventory: [item('warden_jerkin', 1), item('stormsteel_sword', 2)] }, mage));
  await made.pictures.settled();
  assert.deepEqual(made.loads, [`mage/${jerkin}`]);
  assert.equal(made.pictures.image(item('warden_jerkin', 1)), `image of worn:mage/${jerkin} on mage`);
  await made.pictures.settled();
  assert.equal(made.paints.length, 2);
});

void test('a garment with no piece of her own is still pictured, from the shared one', async (): Promise<void> => {
  const made: Bench = bench(mage);
  made.pictures.want(carriedPictures(content, { equipped: emptyEquipment(), inventory: [item('uncut_boots', 1), item('warden_jerkin', 2)] }, mage));
  await made.pictures.settled();
  assert.deepEqual(made.paints, [`woman: worn:${sharedBoots}`, `mage: worn:mage/${jerkin}`]);
  assert.equal(made.pictures.image(item('uncut_boots', 1)), `image of worn:${sharedBoots} on woman`);
});

void test('changing the hero changes the garment and keeps the weapon', async (): Promise<void> => {
  const made: Bench = bench(man);
  const pack: readonly ItemInstance[] = [item('warden_jerkin', 1), item('stormsteel_sword', 2)];
  for (const entry of pack) made.pictures.image(entry);
  await made.pictures.settled();
  assert.deepEqual(made.paints, ['man: worn:warden_jerkin sword_1h']);
  made.rig = mage;
  for (const entry of pack) made.pictures.image(entry);
  await made.pictures.settled();
  assert.deepEqual(made.paints.slice(1), [`mage: worn:mage/${jerkin}`]);
  made.rig = man;
  assert.equal(made.pictures.image(item('warden_jerkin', 1)), 'image of worn:warden_jerkin on man');
});

void test("another player's gear is pictured on that player's body, whoever is playing", async (): Promise<void> => {
  const made: Bench = bench(man);
  assert.equal(made.pictures.imageOn(mage, item('warden_jerkin', 1)), null);
  await made.pictures.settled();
  assert.equal(made.pictures.imageOn(mage, item('warden_jerkin', 1)), `image of worn:mage/${jerkin} on mage`);
  assert.equal(made.pictures.image(item('warden_jerkin', 1)), null);
});
