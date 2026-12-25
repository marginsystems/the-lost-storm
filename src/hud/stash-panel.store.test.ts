import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storeWords } from './stash-panel.ts';

void test('the button that puts gear away counts the pieces it takes, and is only a name when there are none', (): void => {
  assert.equal(storeWords(20), 'Store all gear · 20');
  assert.equal(storeWords(1), 'Store all gear · 1');
  assert.equal(storeWords(0), 'Store all gear');
});
