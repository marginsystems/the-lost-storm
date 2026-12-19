import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Slot } from '../backend/roster.ts';
import { rosterHeroes } from './character-strip-model.ts';

function slot(key: string, hero: string | null): Slot {
  return { key, id: null, legacy: false, name: key, hero, level: 1 };
}

void test('the lobby warms each hero on the roster once, in roster order, and skips a slot with no hero yet', (): void => {
  assert.deepEqual(rosterHeroes([slot('a', 'woman'), slot('b', null), slot('c', 'man'), slot('d', 'woman')]), ['woman', 'man']);
  assert.deepEqual(rosterHeroes([]), []);
});
