import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guideSteps } from './descent-start.ts';

void test('the guide has a page about the Long Stair only where there is one', (): void => {
  const titles: readonly string[] = guideSteps(true).map((step): string => step[0]);
  assert.equal(titles.filter((title: string): boolean => title === 'Take the Long Stair').length, 1);
  assert.deepEqual(guideSteps(false).map((step): string => step[0]), titles.filter((title: string): boolean => title !== 'Take the Long Stair'));
});
