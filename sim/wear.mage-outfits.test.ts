import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { slotKeeps, slotLends } from './content/item-rules.ts';
import { MAGE_RIG } from './mage-looks.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const SHORT_CUTS: RegExp = /^Mage_(?:Halter$|(?:Crop|Mini|Plate_Royal|Citadel|Uniform)_)/;
const NET_SHORTS: RegExp = /^Mage_Net_Shorts_/;
const OPEN_SEAMS: ReadonlySet<string> = new Set(['Mage_Leather_Legs', 'Mage_Plate_Royal_Under']);

void test('every top the Mage wears, her first one included, is cut short and hangs nothing below her belt but a short skirt', (): void => {
  const content = loadContent();
  let tops: number = 0;
  for (const item of content.itemBases.values()) {
    if (item.slot !== 'chest' || item.material === null) continue;
    const worn: readonly string[] = must(item.wearByRig?.get(MAGE_RIG), item.id);
    assert.equal(must(content.wearables.get(must(worn[0], item.id)), item.id).region, 'chest');
    for (const extra of worn.slice(1)) {
      const { region } = must(content.wearables.get(extra), extra);
      assert.ok(slotLends('chest', region) || slotKeeps('chest', region), `${item.id} wears something over its top`);
    }
    for (const piece of must(content.wearables.get(must(worn[0], item.id)), item.id).pieces) assert.match(piece, SHORT_CUTS, item.id);
    tops += 1;
  }
  assert.ok(tops > 0);
});

void test('nothing she wears shows the bare skin that has open seams in it', (): void => {
  for (const { id, pieces } of loadContent().wearables.values()) for (const piece of pieces) assert.ok(!OPEN_SEAMS.has(piece), `${id} wears ${piece}`);
});

void test('some leg gear comes with fishnets, and they come off with it', (): void => {
  const content = loadContent();
  const base: readonly string[] = heroBase(content, MAGE_RIG);
  const wornWith = (legs: string): readonly string[] => lookOf(content, MAGE_RIG, base, wornBasesOf({ legs, feet: 'mudcaked_boots' })).wearables;
  const netted: string[] = [];
  const plain: string[] = [];
  for (const item of content.itemBases.values()) if (item.slot === 'legs' && item.material !== null) (wornWith(item.id).includes('mage_fishnets') ? netted : plain).push(item.id);
  assert.deepEqual(new Set(netted), new Set(['stitched_trousers', 'stalker_leggings', 'mailed_chausses']));
  for (const id of netted) for (const piece of must(content.wearables.get(must(must(content.itemBases.get(id), id).wearByRig?.get(MAGE_RIG)?.[0], id)), id).pieces) assert.match(piece, NET_SHORTS, `${id} leaves bare thigh over its fishnets`);
  assert.ok(plain.length > 0);
  assert.equal(lookOf(content, MAGE_RIG, base, null).wearables.includes('mage_fishnets'), false);
});

void test('the fishnets run down into every closed shoe, and end at her ankle over sandals', (): void => {
  const content = loadContent();
  const base: readonly string[] = heroBase(content, MAGE_RIG);
  const ends: Set<string> = new Set<string>();
  for (const item of content.itemBases.values()) {
    if (item.slot !== 'feet' || item.material === null) continue;
    const worn = lookOf(content, MAGE_RIG, base, wornBasesOf({ legs: 'stitched_trousers', feet: item.id })).wearables.map((id: string) => must(content.wearables.get(id), id));
    const [net, shoe] = [must(worn.find((piece) => piece.region === 'stockings'), item.id), must(worn.find((piece) => piece.region === 'feet'), item.id)];
    assert.equal(net.id, shoe.pieces.includes('Mage_Shoe_Bare_Feet') ? 'mage_fishnets_footless' : 'mage_fishnets', item.id);
    ends.add(net.id);
  }
  assert.equal(ends.size, 2);
});
