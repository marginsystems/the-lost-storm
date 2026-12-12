import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fringeShare } from './ground-spill.ts';

void test('noise tapers off at both ends of the fringe', (): void => {
  for (const noise of [-0.4, 0.4]) {
    assert.ok(fringeShare(0.001, 1, noise) > 0.999);
    assert.ok(fringeShare(0.999, 1, noise) < 0.001);
    assert.equal(fringeShare(1.01, 1, noise), 0);
  }
});
