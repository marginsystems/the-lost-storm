import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFirstSight, FIRST_SIGHT } from './first-sight.ts';
import type { FirstSight } from './first-sight.ts';

const STEP = 0.1;

void test('a new place holds the corner back from the moment it is entered until its name has gone', (): void => {
  const sight: FirstSight = createFirstSight(1);
  assert.equal(sight.step(1, false, STEP), false);
  assert.equal(sight.step(2, false, STEP), true);
  assert.equal(sight.step(2, true, STEP), true);
  assert.equal(sight.step(2, true, STEP), true);
  assert.equal(sight.step(2, false, STEP), false);
});

void test('a place the hero already knows shows everything at once', (): void => {
  const sight: FirstSight = createFirstSight(4);
  assert.equal(sight.step(4, true, STEP), false);
  assert.equal(sight.step(4, false, STEP), false);
});

void test('a name that never comes does not keep the corner hidden', (): void => {
  const sight: FirstSight = createFirstSight(1);
  assert.equal(sight.step(2, false, STEP), true);
  assert.equal(sight.step(2, false, FIRST_SIGHT.waitSeconds + STEP), false);
  assert.equal(sight.step(2, false, STEP), false);
});
