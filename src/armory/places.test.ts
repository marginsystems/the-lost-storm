import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { placesOf } from './places.ts';

const content: Content = loadContent();
const HALL = 'the Hall of Time';

function placesFor(id: string): string[] {
  return placesOf(content, must(content.itemBases.get(id), id));
}

void test('first boots are said to drop more in the Hall of Time', (): void => {
  assert.ok(placesFor('mudcaked_boots').includes(HALL));
});

void test('a piece that starts above every level of a place is not said to drop there', (): void => {
  assert.ok(!placesFor('stormrunner_boots').includes(HALL));
  for (const base of content.itemBases.values()) if (base.minLevel > 20) assert.ok(!placesOf(content, base).includes(HALL), base.id);
});

void test('without leans no place is named', (): void => {
  const boots: ItemBaseDef = must(content.itemBases.get('mudcaked_boots'), 'boots');
  assert.deepEqual(placesOf({ ...content, leaning: false }, boots), []);
});
