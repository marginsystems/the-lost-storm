import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import type { CornerLane, SharedCorners } from './floor-corners.ts';
import { sharedCornersWork } from './floor-corners.ts';
import type { FloorCorner, FloorStack, ShapedFloor } from './floor-stack.ts';
import { createFloorStack, floorQuad, shapedFloor } from './floor-stack.ts';

function shared(positions: readonly number[], other: readonly number[], indices: readonly number[]): SharedCorners {
  const lanes: readonly CornerLane[] = [{ values: positions, width: 3 }, { values: other, width: 1 }];
  return drained(sharedCornersWork(positions, lanes, Uint32Array.from(indices)));
}

function corner(x: number, z: number): FloorCorner {
  return { x, y: 0, z, nx: 0, ny: 1, nz: 0 };
}

void test('corners with the same place and the same values become one, in the order they are first used', (): void => {
  const { vertices, indices } = shared([5, 0, 5, 1, 0, 0, 1, 0, 0, 2, 0, 0], [1, 1, 1, 1], [3, 1, 0, 2, 3, 0]);
  assert.deepEqual([...vertices], [3, 1, 0]);
  assert.deepEqual([...indices], [0, 1, 2, 1, 0, 2]);
});

void test('a corner that differs in one value stays its own, and one nobody uses is left out', (): void => {
  const { vertices, indices } = shared([1, 0, 0, 1, 0, 0, 1, 0, 0, 9, 9, 9], [0.5, 0.500001, 0.5, 0], [0, 1, 2]);
  assert.deepEqual([...vertices], [0, 1]);
  assert.deepEqual([...indices], [0, 1, 0]);
});

void test('two values are the same once the graphics card would read the same number', (): void => {
  const near: number = 0.1 + Number.EPSILON;
  assert.notEqual(near, 0.1);
  assert.deepEqual([...shared([0, 0, 0, 0, 0, 0], [0.1, near], [0, 1]).indices], [0, 0]);
});

void test('a crowded floor keeps every corner of every triangle, and no two corners left are the same', (): void => {
  const places: readonly number[] = Array.from({ length: 6000 }, (_: unknown, at: number): number => (at * 7919) % 400);
  const positions: readonly number[] = places.flatMap((place: number): number[] => [place % 20, 0, Math.floor(place / 20)]);
  const other: readonly number[] = places.map((_: number, at: number): number => at % 3);
  const from: readonly number[] = places.map((_: number, at: number): number => (at * 31) % places.length);
  const { vertices, indices } = shared(positions, other, from);
  const look = (vertex: number): string => `${positions[vertex * 3]} ${positions[vertex * 3 + 2]} ${other[vertex]}`;
  assert.deepEqual([...indices].map((index: number): string => look(vertices[index] ?? 0)), from.map(look));
  assert.equal(new Set([...vertices].map(look)).size, vertices.length);
});

void test('quads side by side share their corners, and a floor of another surface beside them does not', (): void => {
  const stack: FloorStack = must(createFloorStack(['a', 'b'], ['b'], []), 'stack');
  const quad = (x: number, solid: string): void => {
    floorQuad(stack, [corner(x, 0), corner(x + 1, 0), corner(x, 1), corner(x + 1, 1)], [x, 0, x + 1, 0, x, 1, x + 1, 1], [1, 1, 1, 1], solid, [null], []);
  };
  quad(0, 'a');
  quad(1, 'a');
  quad(2, 'b');
  const floor: ShapedFloor = shapedFloor(stack);
  assert.equal(stack.positions.length / 3, 12);
  assert.equal(floor.positions.length / 3, 10);
  assert.deepEqual([...floor.solid], [0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual([...floor.indices], [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 6, 7, 8, 8, 7, 9]);
});
