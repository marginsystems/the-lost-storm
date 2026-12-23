import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeMark } from './projection.ts';
import type { EdgeMark } from './projection.ts';

const SIZE: number = 200;
const MARGIN: number = 10;
const RADIUS: number = SIZE / 2 - MARGIN;

void test('a mark inside the round map stays where it is', (): void => {
  const mark: EdgeMark = edgeMark({ x: 120, y: 90 }, SIZE, SIZE, MARGIN, true);
  assert.deepEqual({ x: mark.x, y: mark.y, inside: mark.inside }, { x: 120, y: 90, inside: true });
});

void test('a mark in the corner of the square, outside the round glass, is pinned to the rim on its own bearing', (): void => {
  for (const point of [{ x: 185, y: 185 }, { x: 15, y: 180 }, { x: 900, y: -400 }]) {
    const mark: EdgeMark = edgeMark(point, SIZE, SIZE, MARGIN, true);
    assert.equal(mark.inside, false);
    assert.ok(Math.abs(Math.hypot(mark.x - SIZE / 2, mark.y - SIZE / 2) - RADIUS) < 1e-9);
    assert.ok(Math.abs(Math.atan2(mark.y - SIZE / 2, mark.x - SIZE / 2) - Math.atan2(point.y - SIZE / 2, point.x - SIZE / 2)) < 1e-9);
  }
});

void test('the open map keeps its square edge', (): void => {
  assert.equal(edgeMark({ x: 185, y: 185 }, SIZE, SIZE, MARGIN).inside, true);
});
