import assert from 'node:assert/strict';
import { test } from 'node:test';
import { treeTiming } from './tree-bench.ts';

void test('one long stall fails the tree budget even when the 95th percentile looks smooth', (): void => {
  const gaps: number[] = Array.from({ length: 239 }, (): number => 16.7);
  assert.deepEqual(treeTiming('wheel', [...gaps, 510]), { phase: 'wheel', worstMs: 510, p95Ms: 16.7, stalls: 1 });
  assert.deepEqual(treeTiming('first open', [100, 101, 32]), { phase: 'first open', worstMs: 101, p95Ms: 101, stalls: 2 });
  assert.equal(treeTiming('pan', [34.1]).p95Ms, 34.1);
  assert.throws((): void => { treeTiming('wheel', []); });
});
