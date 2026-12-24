import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemInstance } from '../../sim/world/types.ts';
import { namedParts } from './named-items.ts';
import type { CopyHints, NamedPart, OwnedItem } from './named-items.ts';
import type { LineNames } from './named-lines.ts';

const ROLLS: Readonly<Record<number, readonly string[]>> = { 1: ['deadly', 'ruinous'], 2: ['deadly', 'serrated'], 3: ['swift'] };

const LINES: LineNames = {
  pattern: /deadly|ruinous|serrated|swift/gi,
  of: (item: ItemInstance): ReadonlySet<string> => new Set<string>(ROLLS[item.uid] ?? []),
};

function owned(uid: number, level: number, worn: boolean = false): OwnedItem {
  return { item: { uid, base: 'wheel', rarity: 'rare', level, affixes: [], ledger: null }, worn };
}

function linked(text: string, items: readonly OwnedItem[], advised: readonly number[] = []): readonly (number | null)[] {
  const hints: CopyHints = { lines: LINES, advised };
  return namedParts(text, items, (item: ItemInstance): readonly string[] => (item.base === 'wheel' ? ['The Unbroken Wheel'] : ['Vital Hood']), hints).flatMap((part: NamedPart): number[] => (part.item === null ? [] : [part.item.uid]));
}

const HUNT: string = 'Then hunt an 80 Unbroken Wheel with Deadly, Ruinous and Serrated: about 13% more damage.';

void test('an item he says to hunt is no link, whatever copy the player owns', (): void => {
  for (const level of [80, 42]) assert.deepEqual(linked(HUNT, [owned(1, level)]), []);
  assert.deepEqual(linked('An 80 Unbroken Wheel with Deadly, Ruinous and Serrated beats it.', [owned(1, 80)]), []);
  const hood: OwnedItem = { item: { uid: 9, base: 'hood', rarity: 'rare', level: 70, affixes: [], ledger: null }, worn: false };
  assert.deepEqual(linked(`Wear the Vital Hood. ${HUNT}`, [owned(1, 80), hood]), [9]);
  assert.deepEqual(linked('Wear the Vital Hood, then hunt an Unbroken Wheel.', [owned(1, 80), hood]), [9]);
  assert.deepEqual(linked('Hunt a better Unbroken Wheel than you have.', [owned(1, 80)]), []);
});

void test('the lines he gives pick the copy that has them', (): void => {
  const three: readonly OwnedItem[] = [owned(1, 80), owned(2, 80), owned(3, 80)];
  assert.deepEqual(linked('Wear the Unbroken Wheel with Deadly and Serrated.', three), [2]);
  assert.deepEqual(linked('Wear the Unbroken Wheel (level 80, Deadly, Ruinous).', three), [1]);
  for (const line of ['Your Unbroken Wheel lacks Serrated.', 'Your level 80 Unbroken Wheel lacks Serrated.']) assert.deepEqual(linked(line, [owned(1, 80)]), [1], line);
});

void test('the copy the audit picks comes before a higher one, and a spare before the worn one', (): void => {
  const three: readonly OwnedItem[] = [owned(1, 82, true), owned(2, 80), owned(3, 78)];
  assert.deepEqual(linked('Wear the Unbroken Wheel.', three), [2]);
  assert.deepEqual(linked('Wear the Unbroken Wheel.', three, [7, 3]), [3]);
  assert.deepEqual(linked('Take off the Unbroken Wheel.', three, [3]), [1]);
  assert.deepEqual(linked('Wear the level 80 Unbroken Wheel.', three, [3]), [2]);
});

void test('a number that is not said to be a level never beats the copy the audit picks, and a percentage counts for nothing', (): void => {
  const two: readonly OwnedItem[] = [owned(1, 12), owned(2, 75)];
  assert.deepEqual(linked('The Unbroken Wheel gives 12 life.', two, [2]), [2]);
  assert.deepEqual(linked('Wear the Unbroken Wheel: about 12% more damage.', two), [2]);
  assert.deepEqual(linked('12% more damage with the Unbroken Wheel.', two), [2]);
});
