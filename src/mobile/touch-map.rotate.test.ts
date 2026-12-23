import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rotateHintFree } from './touch-map.ts';

void test('the turn-your-phone card waits for a lesson or a fight to end, and is not cut short by one', (): void => {
  assert.equal(rotateHintFree(true, false, false), true);
  assert.equal(rotateHintFree(true, true, false), false);
  assert.equal(rotateHintFree(true, true, true), true);
  assert.equal(rotateHintFree(false, false, false), false);
  assert.equal(rotateHintFree(false, false, true), false);
});
