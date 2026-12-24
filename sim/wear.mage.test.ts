import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, type HeroAppearance } from './appearance.ts';
import { loadContent } from './content/content.ts';
import { heroRig } from './hero.ts';
import { MAGE_RIG } from './mage-looks.ts';
import { heroBase, lookOf, wornBasesOf, zoneCharacterNeeds } from './wear.ts';
import { emptyEquipment } from './items.ts';
import { must } from '../test/support.ts';

void test('the Woman is the Mage and needs no other body, with or without a chosen look', (): void => {
  const content = loadContent();
  const woman: string = heroRig(content, 'woman');
  const mage: HeroAppearance = { ...DEFAULT_APPEARANCE, mageLook: 'ember' };
  assert.equal(woman, MAGE_RIG);
  assert.notEqual(heroRig(content, 'man'), MAGE_RIG);
  const zone = must(content.zones.get(content.world.opening ?? ''), 'opening zone');
  const ordinary = zoneCharacterNeeds(content, zone, emptyEquipment(), 'woman');
  const styled = zoneCharacterNeeds(content, zone, emptyEquipment(), 'woman', null, mage);
  const heroBodies = (rigs: ReadonlySet<string>): string[] => [...rigs].filter((rig: string): boolean => content.player.heroes.some((hero): boolean => hero.rig === rig));
  assert.deepEqual(heroBodies(ordinary.rigs), [MAGE_RIG]);
  assert.deepEqual(heroBodies(styled.rigs), [MAGE_RIG]);
  assert.deepEqual(styled.wearables, ordinary.wearables);
  const gear = { ...emptyEquipment(), weapon: { base: 'rusted_blade' } };
  const ordinaryLook = lookOf(content, woman, heroBase(content, woman), gear);
  const mageLook = lookOf(content, MAGE_RIG, heroBase(content, MAGE_RIG), gear);
  assert.ok(ordinaryLook.held.length > 0);
  assert.deepEqual(mageLook.held, ordinaryLook.held);
  assert.deepEqual(mageLook.wearables, ['mage_top', 'mage_sleeves', 'mage_gloves', 'mage_leggings', 'mage_boots']);
  assert.deepEqual(lookOf(content, woman, [], wornBasesOf({ chest: 'traveller_coat', legs: 'traveller_trousers', feet: 'traveller_boots' })).wearables, mageLook.wearables);
});

void test('the Mage wears only her own armour in the lobby and loads those pieces in play', (): void => {
  const content = loadContent();
  const zone = must(content.zones.get('hideout'), 'hideout');
  const weapon = 'rusted_blade';
  const worn = { head: 'crown_of_the_struck_hour', chest: 'salvaged_hauberk', hands: 'iron_vambraces', legs: 'iron_greaves', feet: 'iron_sabatons', charm: 'gale_charm' };
  const equipped = wornBasesOf({ weapon, ...worn });
  const base: readonly string[] = heroBase(content, MAGE_RIG);
  const look = lookOf(content, MAGE_RIG, base, equipped);
  assert.deepEqual(
    new Set(look.wearables),
    new Set(['mage_crown_of_the_struck_hour', 'mage_salvaged_hauberk', 'mage_iron_vambraces', 'mage_iron_greaves', 'mage_dark_stockings', 'mage_iron_sabatons', 'mage_gale_charm_coat']),
  );
  assert.deepEqual(look.hidden, []);
  const bareCharm = lookOf(content, MAGE_RIG, base, wornBasesOf({ charm: 'gale_charm' }));
  assert.ok(bareCharm.wearables.includes('mage_gale_charm'));
  assert.ok(look.held.includes(must(content.itemBases.get(weapon)?.visual, 'weapon visual')));
  const needs = zoneCharacterNeeds(content, zone, equipped, 'woman');
  const defaults: readonly string[] = lookOf(content, MAGE_RIG, base, null).wearables;
  assert.deepEqual(new Set([...needs.wearables].filter((key: string): boolean => key.startsWith('mage/'))),
    new Set([...look.wearables, ...defaults].map((id: string): string => `mage/${id}`)));
});

const OPEN_MAGE_HEADWEAR: ReadonlySet<string> = new Set<string>([
  'mage_circlet',
  'mage_seer_circlet',
  'mage_lens_mask',
  'mage_keeper_loupe',
  'mage_penmakers_circlet',
  'mage_slit_mask',
  'mage_crown_of_the_struck_hour',
]);

const HOSIERY: ReadonlySet<string> = new Set<string>(['models/wear/mage/fishnets.glb', 'models/wear/mage/shoes.glb']);
const SHORT: RegExp = /^Mage_(?:Crop|Mini|High)_/;

void test('the Mage has her own wearable for every armour and charm base', (): void => {
  const content = loadContent();
  for (const item of content.itemBases.values()) {
    if (item.material === null && item.slot !== 'charm') continue;
    const ids: readonly string[] = must(item.wearByRig?.get(MAGE_RIG), item.id);
    const extra: readonly string[] = ids.slice(1);
    const over: readonly string[] = item.slot === 'chest' ? [] : extra;
    assert.ok(over.length <= (item.slot === 'legs' ? 1 : 0), item.id);
    for (const lent of item.slot === 'chest' ? extra : []) assert.deepEqual(must(content.wearables.get(lent), lent).frames, ['mage'], item.id);
    for (const second of over) {
      const added = must(content.wearables.get(second), second);
      assert.equal(added.region, 'stockings', item.id);
      assert.deepEqual(added.frames, ['mage'], item.id);
      assert.ok(HOSIERY.has(added.model), item.id);
    }
    const id: string = must(ids[0], item.id);
    const wearable = must(content.wearables.get(id), id);
    assert.deepEqual(wearable.frames, ['mage'], item.id);
    assert.ok(wearable.model.startsWith('models/wear/mage/'), `${item.id}: ${wearable.model}`);
    if (item.id.startsWith('traveller_')) {
      assert.equal(wearable.model, 'models/wear/mage/default.glb', item.id);
    } else if (item.slot === 'charm') {
      assert.equal(wearable.model, 'models/wear/mage/charms.glb', item.id);
      const coatId: string = must(wearable.fits['coat'], `${id}.fits.coat`);
      const coatWearable = must(content.wearables.get(coatId), coatId);
      assert.equal(coatWearable.model, 'models/wear/mage/charms.glb', coatId);
    } else if (item.slot === 'head') {
      assert.equal(wearable.covers.includes('hair'), !OPEN_MAGE_HEADWEAR.has(id), item.id);
    } else if (item.slot === 'feet') {
      assert.equal(wearable.model, 'models/wear/mage/shoes.glb', item.id);
    } else {
      const short: boolean = wearable.pieces.some((piece: string): boolean => SHORT.test(piece));
      const uniform: boolean = wearable.pieces.some((piece: string): boolean => piece.startsWith('Mage_Uniform_'));
      const plain: string = over.includes('mage_fishnets') ? 'models/wear/mage/fishnets.glb' : 'models/wear/mage/wardrobe.glb';
      const cut: string = short ? 'models/wear/mage/crops.glb' : plain;
      assert.equal(wearable.model, uniform ? 'models/wear/mage/uniforms.glb' : cut, item.id);
      assert.equal(wearable.covers.includes('hair'), false, item.id);
    }
  }
});
