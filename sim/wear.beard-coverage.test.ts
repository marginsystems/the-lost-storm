import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { CREATOR_BEARD, DEFAULT_APPEARANCE } from './appearance.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const content: Content = loadContent();
const RIG: string = 'hero_man';
const LONG_HAIR: string = 'hair_man_long';
const HEADGEAR: readonly { readonly base: string; readonly coversHair: boolean; readonly coversBeard: boolean }[] = [
  { base: 'circlet', coversHair: false, coversBeard: false },
  { base: 'iron_helm', coversHair: true, coversBeard: false },
  { base: 'spangenhelm', coversHair: true, coversBeard: false },
  { base: 'wayfarer_hood', coversHair: true, coversBeard: false },
  { base: 'lens_mask', coversHair: false, coversBeard: true },
  { base: 'slit_mask', coversHair: false, coversBeard: true },
  { base: 'norman_helm', coversHair: true, coversBeard: true },
  { base: 'visored_barbute', coversHair: true, coversBeard: true },
];

void test('headgear can cover each beard style independently of long hair', (): void => {
  for (const [index, beard] of CREATOR_BEARD.entries()) {
    const base: readonly string[] = heroBase(content, RIG, { ...DEFAULT_APPEARANCE, hairStyle: 5, beardStyle: index + 1 });
    const bare: readonly string[] = lookOf(content, RIG, base, null).wearables;
    assert.ok(bare.includes(LONG_HAIR) && bare.includes(beard.id), beard.id);

    for (const headgear of HEADGEAR) {
      const head = must(content.itemBases.get(headgear.base), headgear.base);
      const equipped: readonly string[] = lookOf(content, RIG, base, wornBasesOf({ head: head.id })).wearables;
      const label: string = `${head.id} over ${beard.id}`;
      assert.ok(head.wear.length > 0 && head.wear.every((id: string): boolean => equipped.includes(id)), label);
      assert.equal(equipped.includes(LONG_HAIR), !headgear.coversHair, `${label} hair`);
      assert.equal(equipped.includes(beard.id), !headgear.coversBeard, `${label} beard`);
      assert.deepEqual(lookOf(content, RIG, base, wornBasesOf({})).wearables, bare, `${label} after removal`);
    }
  }
});
