import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OutlinePoint } from './cave-wall-outline.ts';
import { CAVE_WALLS, easeAlong, foldReach, topShade } from './cave-walls.ts';

const point = (x: number, z: number, outX: number, outZ: number): OutlinePoint => ({ x, z, outX, outZ, foot: 0, along: 0 });

void test('one tall column between low ones comes down to them, so no sliver of rock stands alone before a black top', () => {
  const heights: Float32Array = new Float32Array([1, 1, 6, 1, 1, 1]);
  easeAlong(heights, new Float32Array(6).fill(0.5), 1.5);
  assert.deepEqual([...heights], [1, 1, 1.75, 1, 1, 1]);
});

void test('a wall falls to a low stretch step by step, on both sides and round the end of the outline', () => {
  const heights: Float32Array = new Float32Array([1, 9, 9, 9, 9, 9]);
  easeAlong(heights, new Float32Array(6).fill(1), 2);
  assert.deepEqual([...heights], [1, 3, 5, 7, 5, 3]);
});

void test('easing only ever lowers a wall, so what was kept in view stays in view', () => {
  const before: readonly number[] = [4, 2, 7, 7, 3, 5, 6, 1];
  const after: Float32Array = new Float32Array(before);
  easeAlong(after, new Float32Array(before.length).fill(0.4), CAVE_WALLS.fallAlong);
  assert.ok(after.every((height: number, index: number): boolean => height <= (before[index] ?? 0)));
});

void test('a wall that closes in on itself stops before it folds, and a straight or opening one is left free', () => {
  assert.equal(foldReach(point(0, 0, 0, 1), point(1, 0, 0, 1)), Number.POSITIVE_INFINITY);
  assert.equal(foldReach(point(0, 0, -0.5, 0.8), point(1, 0, 0.5, 0.8)), Number.POSITIVE_INFINITY);
  assert.ok(foldReach(point(0, 0, 0.25, 0.97), point(1, 0, -0.25, 0.97)) < 2);
  assert.equal(foldReach(point(0, 0, 1, 0), point(0.1, 0, -1, 0)), CAVE_WALLS.foldLeast);
});

void test('the top of the rock darkens with the way walked across it, so thin rock never turns black at its edge', () => {
  const widest: number = CAVE_WALLS.caps.at(-1) ?? 0;
  assert.equal(topShade(0), CAVE_WALLS.edgeShade);
  assert.equal(topShade(widest), 0);
  assert.ok(topShade(0.3) > CAVE_WALLS.edgeShade * 0.7);
});
