import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridFaces, gridSpots, scatter } from './gl-kit.ts';

void test('a grid covers the whole picture and every face uses its own corners', (): void => {
  const spots: Float32Array = gridSpots(4, 3);
  assert.equal(spots.length, 5 * 4 * 2);
  assert.deepEqual(spots.slice(0, 2), Float32Array.of(0, 0));
  assert.deepEqual(spots.slice(-2), Float32Array.of(1, 1));
  const faces: Uint32Array = gridFaces(4, 3);
  assert.equal(faces.length, 4 * 3 * 6);
  assert.equal(Math.max(...faces), 5 * 4 - 1);
  let covered: number = 0;
  for (let at: number = 0; at < faces.length; at += 3) {
    const corners: readonly (readonly [number, number])[] = Array.from(faces.slice(at, at + 3), (corner: number): readonly [number, number] => [spots[corner * 2] ?? 0, spots[corner * 2 + 1] ?? 0]);
    const [a, b, c] = corners;
    assert.ok(a !== undefined && b !== undefined && c !== undefined);
    const area: number = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    assert.ok(area > 0);
    covered += area;
  }
  assert.ok(Math.abs(covered - 1) < 1e-6);
});

void test('sparks and rain are scattered the same way every time, and evenly', (): void => {
  const one: Float32Array = scatter(400, 7);
  assert.deepEqual(one, scatter(400, 7));
  assert.notDeepEqual(one, scatter(400, 8));
  assert.ok(one.every((share: number): boolean => share >= 0 && share < 1));
  const mean: number = one.reduce((sum: number, share: number): number => sum + share, 0) / one.length;
  assert.ok(Math.abs(mean - 0.5) < 0.05);
});
