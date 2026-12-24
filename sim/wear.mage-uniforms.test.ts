import { test } from 'node:test';
import assert from 'node:assert/strict';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { MAGE_RIG } from './mage-looks.ts';
import { heroRig } from './hero.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const CONTENT = loadContent();
const UNIFORMS: Readonly<Record<string, readonly string[]>> = {
  drover_smock: ['mage_maid_band', 'mage_white_gloves', 'mage_maid_heels', 'mage_white_stockings'],
  penitent_robe: ['mage_nurse_cap', 'mage_white_gloves', 'mage_nurse_heels', 'mage_white_stockings'],
  stitched_tunic: ['mage_pillbox_hat', 'mage_white_gloves', 'mage_steward_heels'],
  militia_tunic: ['mage_peaked_cap', 'mage_white_gloves', 'mage_officer_heels'],
};
const BOOTS: readonly string[] = [...CONTENT.itemBases.values()].filter((item): boolean => item.slot === 'feet').map((item): string => item.id);

function worn(gear: Readonly<Record<string, string>>, rig: string = MAGE_RIG): readonly string[] {
  return lookOf(CONTENT, rig, heroBase(CONTENT, rig), wornBasesOf(gear)).wearables;
}

function pieceIn(wearables: readonly string[], region: string): string | undefined {
  return wearables.find((id: string): boolean => must(CONTENT.wearables.get(id), id).region === region);
}

void test('a uniform comes with its hat, its gloves, its heels and its stockings when she wears nothing of her own there', (): void => {
  for (const [chest, extras] of Object.entries(UNIFORMS)) {
    const look: readonly string[] = worn({ chest, legs: 'marsh_breeches' });
    for (const extra of extras) assert.ok(look.includes(extra), `${chest} comes without ${extra}`);
    assert.equal(pieceIn(look, 'arms'), undefined, `${chest} hides her arms`);
    assert.equal(look.filter((id: string): boolean => id.includes('stockings')).length, extras.some((id: string): boolean => id.includes('stockings')) ? 1 : 0, chest);
  }
});

void test('her own helmet, gloves and fishnets take the place of the ones a uniform lends, and come off again', (): void => {
  for (const chest of Object.keys(UNIFORMS)) {
    const look: readonly string[] = worn({ head: 'iron_helm', chest, hands: 'tanner_gloves', legs: 'stalker_leggings', feet: 'traveller_boots' });
    assert.equal(pieceIn(look, 'head'), 'mage_iron_helm', chest);
    assert.equal(pieceIn(look, 'hands'), 'mage_tanner_gloves', chest);
    assert.equal(pieceIn(look, 'stockings'), 'mage_fishnets', chest);
    assert.equal(pieceIn(worn({ chest, legs: 'stalker_leggings', feet: 'strider_boots' }), 'stockings'), 'mage_fishnets', `${chest} shows the nets of a sandal inside its heels`);
    assert.equal(pieceIn(worn({ chest, feet: 'traveller_boots' }), 'head'), must(UNIFORMS[chest]?.[0], chest));
  }
});

void test('a uniform shows its own heels over whatever boots she wears, and her boots come back with another top', (): void => {
  assert.ok(BOOTS.length > 10);
  const shown: Set<string> = new Set<string>();
  for (const feet of BOOTS) {
    for (const [chest, extras] of Object.entries(UNIFORMS)) {
      const look: readonly string[] = worn({ chest, feet });
      const heels: string = must(pieceIn(look, 'feet'), feet);
      assert.ok(extras.includes(heels), `${chest} over ${feet} shows ${heels}`);
      assert.equal(pieceIn(look, 'stockings'), extras.find((id: string): boolean => id.includes('stockings')), `${chest} over ${feet}`);
    }
    const own: string = must(pieceIn(worn({ chest: 'open_jerkin', feet }), 'feet'), feet);
    assert.ok(!own.endsWith('_heels'), feet);
    shown.add(own);
  }
  assert.equal(shown.size, BOOTS.length);
});

void test('the uniforms are hers alone, and only the top itself is what the item looks like', (): void => {
  const man: string = heroRig(CONTENT, 'man');
  for (const chest of Object.keys(UNIFORMS)) {
    const item = must(CONTENT.itemBases.get(chest), chest);
    assert.equal(must(CONTENT.wearables.get(must(item.wearByRig?.get(MAGE_RIG)?.[0], chest)), chest).region, 'chest');
    for (const id of worn({ chest }, man)) assert.ok(!id.startsWith('mage_'), `the man wears ${id}`);
  }
});
