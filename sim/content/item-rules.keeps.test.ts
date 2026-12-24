import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { itemProblems, slotCovers, slotKeeps, slotLends } from './item-rules.ts';
import type { Content, ItemBaseDef } from './types.ts';
import { ITEM_SLOTS } from './types.ts';

const RIG: string = 'hero_mage';

function problemsOf(content: Content, changed: ItemBaseDef, wearable: string): readonly string[] {
  return itemProblems({ ...content, itemBases: new Map<string, ItemBaseDef>([...content.itemBases, [changed.id, changed]]) }).filter((problem: string): boolean => problem.includes(changed.id) && problem.includes(wearable));
}

function problemsWith(content: Content, id: string, wearable: string): readonly string[] {
  const base: ItemBaseDef = must(content.itemBases.get(id), id);
  const own: readonly string[] = base.wearByRig?.get(RIG) ?? [];
  return problemsOf(content, { ...base, wearByRig: new Map<string, readonly string[]>([[RIG, [...own, wearable]]]) }, wearable);
}

void test('only a top keeps shoes of its own on, and shoes are neither its cover nor on loan', (): void => {
  for (const slot of ITEM_SLOTS) assert.equal(slotKeeps(slot, 'feet'), slot === 'chest', slot);
  for (const region of ['head', 'hands', 'legs', 'stockings', 'neck'] as const) assert.ok(!slotKeeps('chest', region), region);
  assert.ok(!slotCovers('chest', 'feet') && !slotLends('chest', 'feet') && !slotKeeps(null, 'feet'));
});

void test('a top with heels of its own is sound, and gloves with heels are reported', (): void => {
  const content: Content = loadContent();
  assert.deepEqual(problemsWith(content, 'open_jerkin', 'mage_nurse_heels'), []);
  assert.equal(problemsWith(content, 'warden_gloves', 'mage_nurse_heels').length, 1);
});

void test('only an outfit made for one body brings a hat or heels, the look every body shares does not', (): void => {
  const content: Content = loadContent();
  const base: ItemBaseDef = must(content.itemBases.get('open_jerkin'), 'open_jerkin');
  for (const wearable of ['mage_nurse_heels', 'mage_nurse_cap']) {
    const shared: ItemBaseDef = { ...base, wear: [...base.wear, wearable] };
    assert.equal(problemsOf(content, shared, wearable).length, 1, wearable);
    assert.equal(problemsOf(content, { ...shared, wearByRig: new Map<string, readonly string[]>([[RIG, [wearable]]]) }, wearable).length, 1, `${wearable} in both lists`);
  }
});
