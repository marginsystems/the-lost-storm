import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStrideWatch, hasFought, STRIDE } from './stride-watch.ts';
import type { StrideWatch } from './stride-watch.ts';

void test('a hero who has walked far enough by any means has learned to walk', (): void => {
  const watch: StrideWatch = createStrideWatch();
  assert.equal(watch.step({ x: 3, z: 3 }, false), false);
  let x: number = 3;
  let learned: boolean = false;
  while (x - 3 < STRIDE.learned - 1) {
    x += 0.5;
    learned = watch.step({ x, z: 3 }, true);
    assert.equal(learned, false);
  }
  for (let more: number = 0; more < 4; more += 1) learned = watch.step({ x: x += 0.5, z: 3 }, true);
  assert.equal(learned, true);
});

void test('a hero with a fight behind them is never told how to walk, on whatever phone they come back', (): void => {
  assert.equal(hasFought({ level: 1, xp: 0 }), false);
  assert.equal(hasFought({ level: 1, xp: 12 }), true);
  assert.equal(hasFought({ level: 3, xp: 0 }), true);
});

void test('being thrown, pushed or carried to another place is not walking', (): void => {
  const watch: StrideWatch = createStrideWatch();
  watch.step({ x: 0, z: 0 }, false);
  assert.equal(watch.step({ x: 80, z: 30 }, false), false);
  for (let pushed: number = 1; pushed <= 20; pushed += 1) assert.equal(watch.step({ x: 80 + pushed, z: 30 }, false), false);
  assert.equal(watch.step({ x: 100.5, z: 30 }, true), false);
});
