import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { pieceAt } from './mesh-piece.ts';

const SKIRT: readonly (readonly [number, number, number])[] = [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const LEG: readonly (readonly [number, number, number])[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];

function shape(points: readonly (readonly [number, number, number])[], index: readonly number[] | null = null): BufferGeometry {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  if (index !== null) geometry.setIndex([...index]);
  return geometry;
}

function taken(geometry: BufferGeometry, space: Matrix4, spot: Vector3): boolean[] {
  return Array.from({ length: geometry.getAttribute('position').count }, (_none: unknown, vertex: number): number => vertex).map(pieceAt(geometry, space, spot));
}

void test('a piece reaches across a seam where two points share one place, and stops at the next piece', (): void => {
  assert.deepEqual(taken(shape([...SKIRT, ...LEG]), new Matrix4(), new Vector3(0, 0, 1.01)), [true, true, true, true, true, true, false, false, false]);
  assert.deepEqual(taken(shape([...SKIRT, ...LEG], [0, 1, 2, 3, 4, 5, 6, 7, 8]), new Matrix4(), new Vector3(0, 0.01, 0)), [false, false, false, false, false, false, true, true, true]);
});

void test('the place is named in the space of the body, not of the mesh', (): void => {
  assert.deepEqual(taken(shape([...LEG, ...SKIRT]), new Matrix4().makeScale(2, 2, 2), new Vector3(0, 0, 2)), [false, false, false, true, true, true, true, true, true]);
});

void test('a place far from the mesh names no piece', (): void => {
  assert.deepEqual(taken(shape(LEG), new Matrix4(), new Vector3(0, 0, 3)), [false, false, false]);
});
