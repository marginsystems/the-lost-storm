import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lobbyCovered } from './lobby-preparation.ts';

void test('lobby targets remain live through the closing fade and any requested gate frames', (): void => {
  assert.equal(lobbyCovered(false, true, 0), false);
  assert.equal(lobbyCovered(true, false, 0), false);
  assert.equal(lobbyCovered(true, true, 1), false);
  assert.equal(lobbyCovered(true, true, 0), true);
});
