import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { MomentDef, MomentEcho } from './content/moment-types.ts';
import type { Content, ItemBaseDef, WearableDef } from './content/types.ts';
import { pictureSource } from './pictures.ts';
import { heroBase, lookOf, wornBasesOf } from './wear.ts';

const CONTENT: Content = loadContent();

interface WearArt {
  readonly item: string;
  readonly wearable: string;
  readonly mesh: string;
}

const EARLY_OUTFITS: readonly { readonly legs: WearArt; readonly hands: WearArt }[] = [
  {
    legs: { item: 'gravedigger_breeches', wearable: 'gravedigger_breeches', mesh: 'Peasant_Legs' },
    hands: { item: 'tanner_gloves', wearable: 'tanner_gloves', mesh: 'Ranger_Bracers' },
  },
  {
    legs: { item: 'warden_breeches', wearable: 'warden_field_breeches', mesh: 'Warden_Legs' },
    hands: { item: 'warden_gloves', wearable: 'warden_field_gloves', mesh: 'Warden_Bracers' },
  },
];

void test('the early chest and boot pairings select their own artwork and still fit charms over the coat', (): void => {
  const charm: string = must(CONTENT.wearables.get('gale_charm')?.fits['coat'], 'gale charm coat fit');
  for (const rig of ['hero_man', 'hero_wight_woman']) {
    const base: readonly string[] = heroBase(CONTENT, rig);
    const squall: readonly string[] = lookOf(CONTENT, rig, base, wornBasesOf({ chest: 'squall_plate', feet: 'strider_boots', charm: 'gale_charm' })).wearables;
    const warden: readonly string[] = lookOf(CONTENT, rig, base, wornBasesOf({ chest: 'stormwarden_plate', feet: 'warden_boots', charm: 'gale_charm' })).wearables;
    assert.ok(squall.includes('squall_hauberk') && squall.includes('strider_boots') && squall.includes(charm), rig);
    assert.ok(warden.includes('stormwarden_plate') && warden.includes('warden_field_boots') && warden.includes(charm), rig);
  }
});

void test('later equipment sharing the original armor retains its visual definitions', (): void => {
  assert.deepEqual(CONTENT.itemBases.get('cairnheart_plate')?.wear, ['stormwarden_hauberk']);
  assert.deepEqual(CONTENT.itemBases.get('stormrunner_boots')?.wear, ['leather_boots']);
  assert.deepEqual(CONTENT.itemBases.get('millrun_boots')?.wear, ['legend_warden_boots']);
  assert.deepEqual(CONTENT.wearables.get('legend_warden_boots')?.pieces, CONTENT.wearables.get('warden_boots')?.pieces);
});

void test('the early plates leave the shoulders clear while shared armor keeps its original pauldron', (): void => {
  const coatPieces: readonly string[] = ['Ranger_Body', 'Ranger_Belt_1', 'Ranger_Belt_2', 'Ranger_Arms'];
  for (const id of ['squall_hauberk', 'stormwarden_plate']) {
    const coat: WearableDef = must(CONTENT.wearables.get(id), id);
    assert.deepEqual(coat.pieces, coatPieces, id);
    assert.equal(coat.fit, 'coat', id);
    for (const piece of Object.keys(coat.pieceTints ?? {})) assert.ok(coat.pieces.includes(piece), `${id} ${piece}`);
  }
  for (const id of ['ringmail_hauberk', 'stormwarden_hauberk', 'salvaged_mail', 'tunic_pauldron', 'blackened_plate']) {
    assert.ok(must(CONTENT.wearables.get(id), id).pieces.includes('Ranger_Pauldron'), id);
  }
});

void test('early pants and gloves wear and picture their own pieces on both body frames', (): void => {
  for (const { legs, hands } of EARLY_OUTFITS) {
    for (const rig of ['hero_man', 'hero_wight_woman']) {
      const worn: readonly string[] = lookOf(CONTENT, rig, heroBase(CONTENT, rig), wornBasesOf({ legs: legs.item, hands: hands.item })).wearables;
      assert.ok(worn.includes(legs.wearable) && worn.includes(hands.wearable), rig);
    }
    for (const art of [legs, hands]) {
      const item: ItemBaseDef = must(CONTENT.itemBases.get(art.item), art.item);
      assert.deepEqual(item.wear, [art.wearable]);
      assert.equal(item.ground.model, 'worn');
      assert.deepEqual(pictureSource(item), { kind: 'worn', piece: art.wearable });
      assert.deepEqual(must(CONTENT.wearables.get(art.wearable), art.wearable).pieces, [art.mesh]);
    }
    assert.deepEqual(must(CONTENT.wearables.get(hands.wearable), hands.wearable).iconWith, ['Ranger_Arms']);
  }
});

void test('wearable variants leave the original pants and gloves on other items and world characters', (): void => {
  assert.deepEqual(CONTENT.itemBases.get('nightjar_gloves')?.wear, ['tanned_gloves']);
  assert.deepEqual(CONTENT.itemBases.get('gyre_stitched_breeches')?.wear, ['legend_warden_breeches']);
  assert.deepEqual(CONTENT.wearables.get('legend_warden_breeches')?.pieces, CONTENT.wearables.get('warden_breeches')?.pieces);
  assert.deepEqual(CONTENT.itemBases.get('glassweave_gloves')?.wear, ['legend_warden_gloves']);
  assert.deepEqual(CONTENT.wearables.get('legend_warden_gloves')?.pieces, CONTENT.wearables.get('warden_gloves')?.pieces);
  const lookout = must(CONTENT.npcs.get('warden_lookout'), 'warden lookout');
  assert.ok(lookout.wear.includes('warden_breeches') && lookout.wear.includes('warden_gloves'));
  assert.ok([...CONTENT.moments.defs.values()].some((moment: MomentDef): boolean => moment.echoes.some((echo: MomentEcho): boolean => echo.look?.wear.includes('rough_breeches') === true)));
  assert.deepEqual(CONTENT.wearables.get('rough_breeches')?.pieces, ['Ranger_Legs']);
});
