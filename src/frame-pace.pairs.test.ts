import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFramePace, type FramePace } from './frame-pace.ts';

function kept(ticks: readonly number[], pace: FramePace = createFramePace(30)): number[] {
  return ticks.filter((now: number): boolean => pace.due(now));
}

void test('a late frame can be followed by a shorter one when both fit the cap', (): void => {
  const ticks: number[] = [];
  for (let start: number = 0; start < 10000; start += 100) ticks.push(start, start + 42, start + 67);
  assert.deepEqual(kept(ticks), ticks);
});

void test('a shorter step still needs two intervals and cannot take a burst of callbacks', (): void => {
  assert.deepEqual(kept([0, 42, 64, 66, 89, 100]), [0, 42, 66, 100]);
  assert.deepEqual(kept([0, 45, 66, 68, 100, 101]), [0, 45, 68, 101]);
  assert.deepEqual(kept([0, 50, 67, 83, 100]), [0, 50, 83]);
});

void test('a stall or a rate change starts a fresh pair', (): void => {
  const pace: FramePace = createFramePace(30);
  assert.deepEqual(kept([0, 42, 300, 325, 333], pace), [0, 42, 300, 333]);
  pace.setRate(null);
  assert.deepEqual(kept([350, 358, 366], pace), [350, 358, 366]);
  pace.setRate(30);
  assert.deepEqual(kept([400, 425, 433], pace), [400, 433]);
});

void test('fractional deadlines keep 22 ms steps exactly on the paired boundary for a minute', (): void => {
  const ticks: number[] = [0];
  for (let pair: number = 1; pair <= 900; pair += 1) {
    const end: number = (pair * 2000) / 30;
    ticks.push(end - 22, end);
  }
  assert.deepEqual(kept(ticks), ticks);
});

void test('slightly fast pairs cannot drift above 30 frames per second', (): void => {
  const ticks: number[] = [];
  for (let start: number = 0; start + 42 < 60000; start += 66) ticks.push(start, start + 42);
  assert.ok(kept(ticks).length <= 1801);
});
