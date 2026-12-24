import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { ItemBaseDef, WearableDef } from './content/types.ts';
import { MAGE_RIG } from './mage-looks.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const CONTENT = loadContent();
const HER_OWN: ReadonlySet<string> = new Set<string>(['Mage_Shoe_Bare_Legs', 'Mage_Shoe_Bare_Feet', 'Mage_Shoe_Nails']);
const FOOTWEAR: readonly ItemBaseDef[] = [...CONTENT.itemBases.values()].filter((item: ItemBaseDef): boolean => item.slot === 'feet');

function shoeOf(item: ItemBaseDef): WearableDef {
  const ids: readonly string[] = must(item.wearByRig?.get(MAGE_RIG), item.id);
  assert.equal(ids.length, 1, item.id);
  return must(CONTENT.wearables.get(must(ids[0], item.id)), item.id);
}

function leatherOf(shoe: WearableDef): readonly string[] {
  return shoe.pieces.filter((piece: string): boolean => !HER_OWN.has(piece));
}

function stockingsWith(gear: Readonly<Record<string, string>>): string | undefined {
  return lookOf(CONTENT, MAGE_RIG, heroBase(CONTENT, MAGE_RIG), wornBasesOf(gear)).wearables.find((id: string): boolean => must(CONTENT.wearables.get(id), id).region === 'stockings');
}

void test('no two items of footwear share a shoe, and no two are the same colour', (): void => {
  assert.ok(FOOTWEAR.length >= 12);
  const [pieces, colours]: readonly [Map<string, string>, Map<string, string>] = [new Map<string, string>(), new Map<string, string>()];
  for (const item of FOOTWEAR) {
    const shoe: WearableDef = shoeOf(item);
    const leather: readonly string[] = leatherOf(shoe);
    assert.ok(leather.length > 0, item.id);
    for (const piece of leather) {
      assert.equal(pieces.get(piece), undefined, `${item.id} and ${pieces.get(piece)} share ${piece}`);
      pieces.set(piece, item.id);
    }
    const colour: string = must(shoe.pieceTints?.[must(leather[0], item.id)], item.id);
    assert.equal(colours.get(colour), undefined, `${item.id} and ${colours.get(colour)} are both ${colour}`);
    colours.set(colour, item.id);
  }
});

void test('every shoe comes with her own leg, and only a sandal shows her bare foot and its nails', (): void => {
  const open: string[] = [];
  for (const item of FOOTWEAR) {
    const { pieces, fit } = shoeOf(item);
    const bare: boolean = pieces.includes('Mage_Shoe_Bare_Feet');
    assert.notEqual(bare, pieces.includes('Mage_Shoe_Bare_Legs'), `${item.id} has two legs or none`);
    assert.equal(pieces.includes('Mage_Shoe_Nails'), bare, item.id);
    assert.equal(fit === 'bare_foot', bare, item.id);
    if (bare) open.push(item.id);
  }
  assert.deepEqual(new Set(open), new Set(['strider_boots', 'forkstep_boots', 'mist_treader_boots']));
});

void test('greaves cover her knee with dark stockings that reach into a closed shoe and end at the ankle over a sandal', (): void => {
  for (const legs of ['iron_greaves', 'bastion_greaves']) {
    assert.equal(stockingsWith({ legs, feet: 'warden_boots' }), 'mage_dark_stockings', legs);
    assert.equal(stockingsWith({ legs, feet: 'strider_boots' }), 'mage_dark_leggings', legs);
    assert.equal(stockingsWith({ legs, feet: 'strider_boots', chest: 'drover_smock' }), 'mage_dark_stockings', legs);
  }
  assert.equal(stockingsWith({ legs: 'marsh_breeches', feet: 'strider_boots' }), undefined);
});
