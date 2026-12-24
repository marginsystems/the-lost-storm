import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { AffixDef, Content } from '../../sim/content/types.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { lineNames, saidLines } from './named-lines.ts';
import type { LineNames } from './named-lines.ts';

const content: Content = loadContent();
const names: LineNames = lineNames(content, (path: string, shown: string): string => (path.endsWith('/label') ? `${shown}o` : shown));

void test('the lines named right after an item are read up to the next thing he says', (): void => {
  assert.deepEqual(saidLines(' with Deadly, Ruinous and Serrated: about 13% more', names), ['deadly', 'ruinous', 'serrated']);
  assert.deepEqual(saidLines(' (item level 80), Deadly', names), ['deadly']);
  assert.deepEqual(saidLines(' is the one to wear for now, and later on something Deadly', names), []);
});

void test('an item has the names of its rolled lines in both languages, and none before it is read', (): void => {
  const affix: AffixDef = must([...content.affixes.values()].find((entry: AffixDef): boolean => entry.label === 'Deadly'), 'Deadly');
  const item: ItemInstance = { uid: 1, base: 'hood', rarity: 'rare', level: 60, affixes: [{ affix: affix.id, value: 1 }], ledger: null };
  assert.deepEqual([...names.of(item)], ['deadly', 'deadlyo']);
  assert.equal(names.of({ ...item, unidentified: true }).size, 0);
});
