import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cropOf, tucked } from './mage-crop-shape.ts';

const HEIGHTS: readonly number[] = [0.76, 0.78, 0.93, 1.04, 1.05, 1.19];

void test('a crop keeps only the triangles that lie wholly inside its reach', (): void => {
  const crop = cropOf(HEIGHTS, [0, 1, 2, 2, 3, 4, 3, 4, 5], { low: 1, high: 2 });
  assert.deepEqual(crop.kept, [3, 4, 5]);
  assert.deepEqual(crop.order, [0, 1, 2]);
});

void test('a crop shares a corner two triangles meet at', (): void => {
  const crop = cropOf(HEIGHTS, [3, 4, 5, 5, 4, 2], { low: 0.9, high: 2 });
  assert.deepEqual(crop.kept, [3, 4, 5, 2]);
  assert.deepEqual(crop.order, [0, 1, 2, 2, 1, 3]);
});

void test('a crop that reaches nothing is empty', (): void => {
  assert.deepEqual(cropOf(HEIGHTS, [0, 1, 2], { low: 2, high: 3 }), { kept: [], order: [] });
});

void test('tucking an edge in hangs one strip under it and leaves the crop as it was', (): void => {
  const tuck = tucked({ kept: [4, 7, 9], order: [0, 1, 2] }, [[0, 1]]);
  assert.deepEqual(tuck.kept, [4, 7, 9, 4, 7]);
  assert.deepEqual(tuck.order, [0, 1, 2, 1, 0, 3, 1, 3, 4]);
});
