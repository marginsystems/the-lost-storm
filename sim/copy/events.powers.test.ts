import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seenBy } from './events.ts';

const ME: number = 1;
const FRIEND: number = 2;

void test('a member hears their own buffs come and go, and never a friend\'s', (): void => {
  assert.equal(seenBy({ type: 'powers_changed', hero: ME }, ME, FRIEND), true);
  assert.equal(seenBy({ type: 'powers_changed', hero: FRIEND }, ME, FRIEND), false);
});
