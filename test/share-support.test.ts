import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareOf } from './share-support.ts';

void test('the shares together hold every item exactly once, whatever the count', (): void => {
  for (const count of [0, 1, 2, 3, 7, 43]) {
    const items: readonly number[] = Array.from({ length: count }, (_: unknown, index: number): number => index);
    const together: readonly number[] = [1, 2, 3].flatMap((part: number): readonly number[] => shareOf(items, part, 3));
    assert.deepEqual(together.toSorted((a: number, b: number): number => a - b), items);
  }
});
