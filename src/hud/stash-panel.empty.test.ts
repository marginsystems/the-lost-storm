import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyWords } from './stash-panel.ts';

void test('an empty stash says how to fill it, in the words of the hand that holds it', (): void => {
  assert.match(emptyWords(0, false, 0, false) ?? '', /Click an item/);
  assert.match(emptyWords(0, true, 0, true) ?? '', /Tap an item/);
});

void test('a search that finds nothing says so, and a stash with something to show stays quiet', (): void => {
  assert.equal(emptyWords(4, true, 0, false), 'Nothing in the stash matches');
  assert.equal(emptyWords(4, true, 2, false), null);
  assert.equal(emptyWords(4, false, 0, false), null);
});
