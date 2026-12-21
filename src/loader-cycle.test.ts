import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LoaderTiming } from './loader-cycle.ts';
import { COVER_LIMIT, coverExitAt, LOADER_CYCLE, loaderCycles, loaderExitAt } from './loader-cycle.ts';

const TIMING: LoaderTiming = { showDelayMs: 100, cycleMs: 500 };

void test('a load that ends before the show delay never shows the mark', (): void => {
  assert.equal(loaderExitAt(60, TIMING), 60);
});

void test('once shown the mark plays at least one full cycle, however soon the load ends', (): void => {
  assert.equal(loaderExitAt(120, TIMING), 600);
});

void test('the mark leaves only on a cycle boundary, the first one after the load ends', (): void => {
  assert.equal(loaderExitAt(600, TIMING), 600);
  assert.equal(loaderExitAt(601, TIMING), 1100);
  assert.equal(loaderExitAt(1430, TIMING), 1600);
  for (const done of [150, 333, 777, 2049]) assert.equal((loaderExitAt(done, TIMING) - TIMING.showDelayMs) % TIMING.cycleMs, 0);
});

void test('the mark stops after the cycle it leaves on, so its pixels rest dark through the exit', (): void => {
  assert.equal(loaderCycles(loaderExitAt(LOADER_CYCLE.showDelayMs + 1)), 1);
  assert.equal(loaderCycles(loaderExitAt(LOADER_CYCLE.showDelayMs + LOADER_CYCLE.cycleMs + 1)), 2);
  assert.equal(loaderCycles(loaderExitAt(LOADER_CYCLE.showDelayMs + 3 * LOADER_CYCLE.cycleMs)), 3);
  assert.equal(loaderCycles(loaderExitAt(LOADER_CYCLE.showDelayMs - 1)), 0);
});

void test('the shared cycle stays under a second so a crossing grows by less than one cycle', (): void => {
  const cycle: number = LOADER_CYCLE.cycleMs;
  assert.ok(cycle < 1000);
  for (let done: number = LOADER_CYCLE.showDelayMs; done < 4000; done += 13) assert.ok(loaderExitAt(done) - done <= LOADER_CYCLE.cycleMs);
});

void test('the veil skips the mark only when it can lift with the cover up under the show delay, lift included', (): void => {
  const lastSkip: number = LOADER_CYCLE.showDelayMs - COVER_LIMIT.liftLeadMs;
  assert.equal(coverExitAt(lastSkip, lastSkip - 40), null);
  assert.equal(coverExitAt(0, 0), null);
});

void test('a cover that runs past the skip window shows the mark for one whole cycle, even if the mark clock started late', (): void => {
  const lastSkip: number = LOADER_CYCLE.showDelayMs - COVER_LIMIT.liftLeadMs;
  const once: number = LOADER_CYCLE.showDelayMs + LOADER_CYCLE.cycleMs;
  assert.equal(coverExitAt(lastSkip + 1, lastSkip - 40), once);
  assert.equal(coverExitAt(LOADER_CYCLE.showDelayMs + 30, LOADER_CYCLE.showDelayMs - 10), once);
  assert.equal(coverExitAt(once + 100, once + 60), LOADER_CYCLE.showDelayMs + 2 * LOADER_CYCLE.cycleMs);
});

void test('the mark is up within the cover limit, lift lead included', (): void => {
  assert.ok(LOADER_CYCLE.showDelayMs + COVER_LIMIT.liftLeadMs <= 300);
});
