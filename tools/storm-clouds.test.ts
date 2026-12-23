import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Picture, StormPlan } from './storm-clouds.ts';
import { STORM_BANKS, stormBank } from './storm-clouds.ts';

const SMALL = { width: 40, height: 50, rows: 40, slices: 12 } as const;

function small(plan: StormPlan): StormPlan {
  return { ...plan, ...SMALL };
}

function meanAlpha({ width, height, pixels }: Picture, column: number): number {
  let sum: number = 0;
  for (let row: number = 0; row < height; row += 1) sum += pixels[(row * width + column) * 4 + 3] ?? 0;
  return sum / height;
}

void test('a bank is solid at its outer side and clear where the two meet', (): void => {
  const left: Picture = stormBank(small(STORM_BANKS.left));
  assert.ok(meanAlpha(left, 1) > 235, String(meanAlpha(left, 1)));
  assert.ok(meanAlpha(left, SMALL.width - 1) < 12, String(meanAlpha(left, SMALL.width - 1)));
});

void test('the right bank faces the left one and is not its twin', (): void => {
  const left: Picture = stormBank(small(STORM_BANKS.left));
  const right: Picture = stormBank(small(STORM_BANKS.right));
  assert.ok(meanAlpha(right, SMALL.width - 2) > 235);
  assert.ok(meanAlpha(right, 0) < 12);
  assert.notEqual(STORM_BANKS.left.seed, STORM_BANKS.right.seed);
  assert.notDeepEqual(left.pixels, right.pixels);
});

void test('the same plan always gives the same picture', (): void => {
  assert.deepEqual(stormBank(small(STORM_BANKS.left)).pixels, stormBank(small(STORM_BANKS.left)).pixels);
});
