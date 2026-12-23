import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { MAGE_RIG } from './mage-looks.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const SHORT_CUTS: RegExp = /^Mage_(?:Halter$|(?:Crop|Mini|Plate_Royal|Citadel)_)/;

void test('every top the Mage wears, her first one included, ends under the bust and hangs nothing below her belt but a short skirt', (): void => {
  const content = loadContent();
  let tops: number = 0;
  for (const item of content.itemBases.values()) {
    if (item.slot !== 'chest' || item.material === null) continue;
    const worn: readonly string[] = must(item.wearByRig?.get(MAGE_RIG), item.id);
    assert.equal(worn.length, 1, `${item.id} wears something over its top`);
    for (const piece of must(content.wearables.get(must(worn[0], item.id)), item.id).pieces) assert.match(piece, SHORT_CUTS, item.id);
    tops += 1;
  }
  assert.ok(tops > 0);
});

void test('some leg gear comes with fishnets, and they come off with it', (): void => {
  const content = loadContent();
  const base: readonly string[] = heroBase(content, MAGE_RIG);
  const wornWith = (legs: string): readonly string[] => lookOf(content, MAGE_RIG, base, wornBasesOf({ legs, feet: 'mudcaked_boots' })).wearables;
  const netted: string[] = [];
  const plain: string[] = [];
  for (const item of content.itemBases.values()) if (item.slot === 'legs' && item.material !== null) (wornWith(item.id).includes('mage_fishnets') ? netted : plain).push(item.id);
  assert.deepEqual(new Set(netted), new Set(['stitched_trousers', 'stalker_leggings', 'mailed_chausses']));
  assert.ok(plain.length > 0);
  assert.equal(lookOf(content, MAGE_RIG, base, null).wearables.includes('mage_fishnets'), false);
});

void test('the fishnets end at the top of whatever boots she wears', (): void => {
  const content = loadContent();
  const base: readonly string[] = heroBase(content, MAGE_RIG);
  const cuts: Map<string, Set<string>> = new Map<string, Set<string>>();
  for (const item of content.itemBases.values()) {
    if (item.slot !== 'feet' || item.material === null) continue;
    const worn: readonly string[] = lookOf(content, MAGE_RIG, base, wornBasesOf({ legs: 'stitched_trousers', feet: item.id })).wearables;
    const net = must(worn.map((id: string) => content.wearables.get(id)).find((piece) => piece?.region === 'stockings'), item.id);
    const boot: string = must(must(content.wearables.get(must(item.wearByRig?.get(MAGE_RIG)?.[0], item.id)), item.id).pieces[0], item.id);
    const known: Set<string> = cuts.get(boot) ?? new Set<string>();
    cuts.set(boot, known);
    known.add(must(net.pieces[0], net.id));
  }
  assert.deepEqual(cuts, new Map<string, Set<string>>([
    ['Mage_Woven_Boots', new Set(['Mage_Fishnets_Ankle'])],
    ['Mage_Leather_Boots', new Set(['Mage_Fishnets_Calf'])],
    ['Mage_Boots', new Set(['Mage_Fishnets_Knee'])],
    ['Mage_Mail_Boots', new Set(['Mage_Fishnets_Armoured'])],
    ['Mage_Plate_Boots', new Set(['Mage_Fishnets_Armoured'])],
  ]));
});
