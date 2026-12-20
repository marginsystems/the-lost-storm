import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef, RarityDef } from '../../sim/content/types.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { TipRehearsal } from './tip-rehearsal.ts';
import { createTipRehearsal, rehearsalItems } from './tip-rehearsal.ts';

const content: Content = loadContent();

void test('the rehearsed tooltips show every rarity once, with weapons and armour, with and without a power', (): void => {
  const items: ItemInstance[] = rehearsalItems(content, 12);
  assert.deepEqual(items.map((item: ItemInstance): string => item.rarity), content.rarities.map((rarity: RarityDef): string => rarity.id));
  const bases: ItemBaseDef[] = items.flatMap((item: ItemInstance): ItemBaseDef[] => {
    const base: ItemBaseDef | undefined = content.itemBases.get(item.base);
    return base === undefined ? [] : [base];
  });
  assert.equal(bases.length, items.length);
  const kinds: Set<string> = new Set<string>(bases.map((base: ItemBaseDef): string => `${base.slot === 'weapon'} ${base.power !== null}`));
  assert.equal(kinds.size, 4);
  assert.ok(items.every((item: ItemInstance): boolean => item.level === 12));
});

void test('one tooltip is laid out a step, each once in a place, and all of them again in the next place', (): void => {
  const laid: number[] = [];
  const rehearsal: TipRehearsal = createTipRehearsal(3, (at: number): void => void laid.push(at));
  const floor: object = {};
  rehearsal.step(floor);
  assert.deepEqual(laid, [0]);
  for (let n: number = 0; n < 5; n += 1) rehearsal.step(floor);
  assert.deepEqual(laid, [0, 1, 2]);
  const below: object = {};
  for (let n: number = 0; n < 5; n += 1) rehearsal.step(below);
  assert.deepEqual(laid, [0, 1, 2, 0, 1, 2]);
});

void test('leaving a place midway starts over in the next one', (): void => {
  const laid: number[] = [];
  const rehearsal: TipRehearsal = createTipRehearsal(3, (at: number): void => void laid.push(at));
  rehearsal.step({});
  rehearsal.step({});
  assert.deepEqual(laid, [0, 0]);
});
