import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemInstance } from '../../sim/world/types.ts';
import { namedParts } from './named-items.ts';
import type { NamedPart, OwnedItem } from './named-items.ts';

const NAMES: Readonly<Record<string, readonly string[]>> = {
  idol: ['Faultline Idol', 'Ídolo de la Falla'],
  hood: ['Vital Hood'],
  longer: ['Vital Hood of Rain'],
  glove: ['The Quiet Glove'],
  jade: ['翡翠の冠', 'Jade Crown'],
};

function owned(uid: number, base: string, level: number, worn: boolean = false): OwnedItem {
  return { item: { uid, base, rarity: 'rare', level, affixes: [], ledger: null }, worn };
}

function parts(text: string, items: readonly OwnedItem[]): readonly (readonly [string, number | null, readonly number[]])[] {
  return namedParts(text, items, (item: ItemInstance): readonly string[] => NAMES[item.base] ?? []).map((part: NamedPart): readonly [string, number | null, readonly number[]] => [part.text, part.item?.uid ?? null, part.points]);
}

void test('every named item becomes a part of its own and the text stays whole', (): void => {
  const found = parts('Wear the faultline idol, then the Vital Hood of Rain.', [owned(1, 'idol', 80), owned(2, 'hood', 70), owned(3, 'longer', 71)]);
  assert.deepEqual(found, [['Wear the ', null, []], ['faultline idol', 1, [1]], [', then the ', null, []], ['Vital Hood of Rain', 3, [3]], ['.', null, []]]);
});

void test('a level near the name picks the item of that level, and without one every match is pointed at', (): void => {
  const two: readonly OwnedItem[] = [owned(1, 'hood', 60), owned(2, 'hood', 75)];
  assert.deepEqual(parts('Take the level 60 Vital Hood', two)[1], ['Vital Hood', 1, [1]]);
  assert.deepEqual(parts('Vital Hood (level 60)', two)[0], ['Vital Hood', 1, [1]]);
  assert.deepEqual(parts('Vital Hood', two), [['Vital Hood', 2, [2, 1]]]);
  assert.deepEqual(parts('El Vital Hood (nivel 60)', two)[1], ['Vital Hood', 1, [1]]);
  assert.deepEqual(parts('Vital Hood gives 12 life', two)[0], ['Vital Hood', 2, [2, 1]]);
});

void test('a level he states that no owned copy has matches nothing', (): void => {
  const two: readonly OwnedItem[] = [owned(1, 'hood', 60), owned(2, 'hood', 75)];
  for (const text of ['the level 12 Vital Hood', 'Vital Hood (item level 12)']) assert.deepEqual(parts(text, two), [[text, null, []]]);
});

void test('a worn item is linked but never pointed at', (): void => {
  assert.deepEqual(parts('Take off the Vital Hood', [owned(1, 'hood', 60, true)])[1], ['Vital Hood', 1, []]);
});

void test('names match in either language, with or without the article, and never inside a word', (): void => {
  assert.deepEqual(parts('Ponte el Ídolo de la Falla', [owned(1, 'idol', 80)])[1], ['Ídolo de la Falla', 1, [1]]);
  assert.deepEqual(parts('your Quiet Glove', [owned(1, 'glove', 80)])[1], ['Quiet Glove', 1, [1]]);
  assert.deepEqual(parts('倉庫の翡翠の冠を着けて', [owned(1, 'jade', 80)])[1], ['翡翠の冠', 1, [1]]);
  assert.deepEqual(parts('Vital Hoods', [owned(1, 'hood', 60)]), [['Vital Hoods', null, []]]);
  assert.deepEqual(parts('Nothing for you', []), [['Nothing for you', null, []]]);
});
