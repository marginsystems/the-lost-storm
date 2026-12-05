import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { emptyEquipment, generateItem, rarityOf } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { wornWearables } from '../../sim/wear.ts';
import type { Equipment, ItemInstance } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { markUniforms, wearAccentFor } from './wear-accent.ts';

const content: Content = loadContent();

function wearable(id: string): WearableDef {
  return must(content.wearables.get(id), id);
}

void test('named legendary bases select distinctive wearables without changing shared ordinary silhouettes', (): void => {
  const equipped: Equipment = emptyEquipment();
  const gloves: ItemInstance = must(generateItem(content, createRng(7), 100, 50, 'wirethread_gloves', 'rare'), 'wirethread gloves');
  const helm: ItemInstance = must(generateItem(content, createRng(8), 101, 50, 'bellwether_helm', 'rare'), 'bellwether helm');
  equipped.hands = gloves;
  equipped.head = helm;
  assert.equal(rarityOf(content, gloves).name, 'Legendary');
  assert.equal(rarityOf(content, helm).name, 'Legendary');
  const visible: readonly string[] = wornWearables(content, heroRig(content, null), [], equipped);
  assert.ok(visible.includes('wirethread_bracers'));
  assert.ok(visible.includes('bellwether_helm'));
  assert.equal(wearable('wirethread_bracers').model, wearable('warden_gloves').model);
  assert.equal(wearable('bellwether_helm').model, wearable('stormcrest_helm').model);
  assert.equal(wearAccentFor(wearable('warden_gloves'), 'MI_Ranger'), undefined);
  assert.equal(wearAccentFor(wearable('stormcrest_helm'), '04___Default'), undefined);
});

void test('the crown tips and helm ornament are selected separately from adjacent metals', (): void => {
  const crown: WearableDef = wearable('struck_hour_crown');
  const helm: WearableDef = wearable('bellwether_helm');
  assert.equal(wearAccentFor(crown, 'storm_tip:solid'), crown.accent);
  assert.equal(wearAccentFor(crown, 'storm_gold:solid'), undefined);
  assert.equal(wearAccentFor(wearable('crown_tines'), 'storm_tip:solid'), undefined);
  assert.equal(wearAccentFor(helm, '04___Default'), helm.accent);
  assert.equal(wearAccentFor(helm, '03___Default'), undefined);
  assert.equal(markUniforms(helm.accent), null);
});

void test('wirethread carries its own small UV mark on the bracer atlas', (): void => {
  const accent = wearAccentFor(wearable('wirethread_bracers'), 'MI_Ranger');
  const mark = must(markUniforms(accent), 'wirethread mark');
  assert.deepEqual(mark.uWearMark.value.toArray(), [0.037, 0.586, 0.024, 0.011]);
  assert.ok(mark.uWearAccent.value.b > mark.uWearAccent.value.r);
});
