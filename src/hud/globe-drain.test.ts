import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAIN, FULL_DRAIN, sloshDegrees, stepDrain } from './globe-drain.ts';
import type { DrainState } from './globe-drain.ts';

void test('a loss drains late, and a little healing meanwhile does not cut it short', (): void => {
  const full: DrainState = stepDrain(FULL_DRAIN, 1, 0.016);
  assert.equal(full.left, 0);
  const hit: DrainState = stepDrain(full, 0.6, 0.016);
  assert.equal(hit.drainTo, 0.6);
  assert.equal(hit.left, DRAIN.seconds);
  const mending: DrainState = stepDrain(hit, 0.62, 0.1);
  assert.equal(mending.drainTo, 0.6);
  const settled: DrainState = stepDrain(mending, 0.62, DRAIN.seconds);
  assert.equal(settled.drainTo, 0.62);
  assert.equal(settled.left, 0);
});

void test('every further hit starts the wait again', (): void => {
  const first: DrainState = stepDrain({ fill: 0.8, drainTo: 0.8, left: 0 }, 0.7, 0.016);
  const second: DrainState = stepDrain(stepDrain(first, 0.7, 0.5), 0.5, 0.016);
  assert.equal(second.drainTo, 0.5);
  assert.equal(second.left, DRAIN.seconds);
});

void test('a heavy blow rocks the glass harder than a light one, and a scratch or the first fill not at all', (): void => {
  assert.equal(sloshDegrees(-1, 1), 0);
  assert.equal(sloshDegrees(0.9, 0.89), 0);
  assert.ok(sloshDegrees(1, 0.7) > sloshDegrees(1, 0.92));
  assert.equal(sloshDegrees(1, 0), DRAIN.sloshMost);
});
