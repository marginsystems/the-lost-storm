import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tierRose } from './flask-offer.ts';

void test('a flask lights up when it gains a tier, not when it is first shown', (): void => {
  assert.equal(tierRose(null, 2), false);
  assert.equal(tierRose(1, 1), false);
  assert.equal(tierRose(1, 2), true);
  assert.equal(tierRose(2, 0), false);
});
