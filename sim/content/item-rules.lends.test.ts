import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import { itemProblems, slotLends } from './item-rules.ts';
import type { Content, ItemBaseDef } from './types.ts';
import { ITEM_SLOTS } from './types.ts';

const RIG: string = 'hero_mage';

void test('a top may lend a hat, gloves and stockings, and no other slot lends anything', (): void => {
  for (const region of ['head', 'hands', 'stockings'] as const) assert.ok(slotLends('chest', region), region);
  for (const region of ['legs', 'feet', 'hair', 'neck'] as const) assert.ok(!slotLends('chest', region), region);
  for (const slot of ITEM_SLOTS) if (slot !== 'chest') assert.ok(!slotLends(slot, 'head') && !slotLends(slot, 'stockings'), slot);
  assert.ok(!slotLends(null, 'head'));
});

void test('a top that brings trousers of its own is still reported', (): void => {
  const content: Content = loadContent();
  const smock: ItemBaseDef = must(content.itemBases.get('drover_smock'), 'drover_smock');
  const top: string = must(smock.wearByRig?.get(RIG)?.[0], 'top');
  const greedy: ItemBaseDef = { ...smock, wearByRig: new Map<string, readonly string[]>([[RIG, [top, 'mage_iron_greaves']]]) };
  const problems: readonly string[] = itemProblems({ ...content, itemBases: new Map<string, ItemBaseDef>([...content.itemBases, [greedy.id, greedy]]) });
  assert.ok(problems.some((problem: string): boolean => problem.includes('drover_smock') && problem.includes('mage_iron_greaves')));
});
