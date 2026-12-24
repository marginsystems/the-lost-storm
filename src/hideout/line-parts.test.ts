import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemInstance } from '../../sim/world/types.ts';
import { itemSpans, lineParts } from './line-parts.ts';
import type { LinePart } from './line-parts.ts';
import type { NamedPart } from './named-items.ts';

const HOOD: ItemInstance = { uid: 1, base: 'hood', rarity: 'rare', level: 60, affixes: [], ledger: null };
const ITEMS: readonly NamedPart[] = [{ text: 'Wear the ', item: null, unsure: false }, { text: 'Vital Hood', item: HOOD, unsure: false }, { text: ', then take Far Crossing.', item: null, unsure: false }];

void test('items and places split one line, and the text stays whole', (): void => {
  const text: string = ITEMS.map((part: NamedPart): string => part.text).join('');
  assert.deepEqual(itemSpans(ITEMS), [{ start: 9, end: 19 }]);
  const start: number = text.indexOf('Far');
  const parts: readonly LinePart[] = lineParts(ITEMS, [{ start, end: start + 12, place: 'storm_blade_far' }]);
  assert.deepEqual(parts.map((part: LinePart): string => `${part.kind}:${part.text}`), ['text:Wear the ', 'item:Vital Hood', 'text:, then take ', 'place:Far Crossing', 'text:.']);
  assert.equal(parts.map((part: LinePart): string => part.text).join(''), text);
});

void test('a line with nothing named is one piece of text', (): void => {
  assert.deepEqual(lineParts([{ text: 'Rest well.', item: null, unsure: false }], []), [{ kind: 'text', text: 'Rest well.' }]);
});
