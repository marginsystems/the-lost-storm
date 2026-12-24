import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tuckedIn, type TuckPlan } from './mage-cloth-shape.ts';

const HEIGHTS: readonly number[] = [0.7, 0.8, 0.805, 0.81, 0.9];

function depths(plan: TuckPlan): readonly number[] {
  const wall = { positions: HEIGHTS.flatMap((height: number): number[] => [0, height, 1]), normals: HEIGHTS.flatMap((): number[] => [0, 0, 1]) };
  const moved: readonly number[] = tuckedIn(wall, plan);
  assert.deepEqual(moved.filter((_: number, at: number): boolean => at % 3 === 1), HEIGHTS);
  return HEIGHTS.map((_: number, index: number): number => 1 - (moved[index * 3 + 2] ?? 0));
}

void test('cloth is drawn in under the piece over it and stays where it is seen', (): void => {
  const below: readonly number[] = depths({ shown: 0.81, hidden: 0.8, in: 0.004 });
  for (const [index, wanted] of [0.004, 0.004, 0.002, 0, 0].entries()) assert.ok(Math.abs((below[index] ?? 0) - wanted) < 1e-9, `${below[index]} at ${HEIGHTS[index]}`);
});

void test('the hidden end can be the upper one', (): void => {
  const above: readonly number[] = depths({ shown: 0.8, hidden: 0.81, in: 0.004 });
  for (const [index, wanted] of [0, 0, 0.002, 0.004, 0.004].entries()) assert.ok(Math.abs((above[index] ?? 0) - wanted) < 1e-9, `${above[index]} at ${HEIGHTS[index]}`);
});
