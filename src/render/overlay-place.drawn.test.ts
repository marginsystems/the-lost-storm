import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawn } from './overlay-place.ts';

void test('a piece of the screen that is hidden or faded out leaves its place free for a name', (): void => {
  assert.equal(drawn({ visibility: 'visible', opacity: '1' }), true);
  assert.equal(drawn({ visibility: 'visible', opacity: '0.4' }), true);
  assert.equal(drawn({ visibility: 'visible', opacity: '0' }), false);
  assert.equal(drawn({ visibility: 'hidden', opacity: '1' }), false);
});
