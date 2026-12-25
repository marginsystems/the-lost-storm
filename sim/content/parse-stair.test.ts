import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stairRules } from './parse-stair.ts';

const RULES = { goldShare: 0.5, items: 3, itemsMore: 1, mostSteps: 5, mostItems: 48, deepFrom: 80, deepTimes: 2 } as const;

void test('the rules of the stair read as written, and a missing, broken or fractional number is refused by name', (): void => {
  assert.deepEqual(stairRules(RULES, 'stair'), RULES);
  assert.throws((): unknown => stairRules({ ...RULES, items: undefined }, 'stair'), /stair\.items/);
  assert.throws((): unknown => stairRules({ ...RULES, itemsMore: 1.5 }, 'stair'), /stair\.itemsMore.*whole number/);
  assert.throws((): unknown => stairRules({ ...RULES, goldShare: 1.5 }, 'stair'), /stair\.goldShare.*from 0 to 1/);
  assert.throws((): unknown => stairRules([], 'stair'), /stair/);
});
