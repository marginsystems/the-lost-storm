import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CORNER_TERRAIN, terrainFits } from './corner-terrain.ts';
import { mapMatrix, toMap } from './projection.ts';
import type { MapMatrix } from './projection.ts';

const size = { width: 112, height: 112, ratio: 3 } as const;
const frame = { scale: 3, squash: 0.7, centreX: 56, centreY: 56, focusX: 20, focusZ: 30 } as const;

void test('walking across the phone map reuses the same terrain until a padded edge would enter view', (): void => {
  const matrix: MapMatrix = mapMatrix(frame);
  const anchor = { ...size, matrix };
  for (const x of [17, 19.5, 20, 20.125, 23]) {
    const moving: MapMatrix = mapMatrix({ ...frame, focusX: x });
    assert.ok(terrainFits(anchor, moving, size));
    const point = toMap(matrix, x, frame.focusZ);
    assert.ok(Math.abs(point.x - matrix.e + moving.e - frame.centreX) < 1e-9);
    assert.ok(Math.abs(point.y - matrix.f + moving.f - frame.centreY) < 1e-9);
  }
  for (const step of [-CORNER_TERRAIN.margin, CORNER_TERRAIN.margin]) {
    assert.ok(!terrainFits(anchor, { ...matrix, e: matrix.e + step }, size));
    assert.ok(!terrainFits(anchor, { ...matrix, f: matrix.f + step }, size));
  }
});

void test('zoom, rotation, ratio and size changes rebuild the phone terrain', (): void => {
  const matrix: MapMatrix = mapMatrix(frame);
  const anchor = { ...size, matrix };
  assert.ok(!terrainFits(anchor, mapMatrix({ ...frame, scale: 4 }), size));
  assert.ok(!terrainFits(anchor, { ...matrix, b: -matrix.b }, size));
  assert.ok(!terrainFits(anchor, matrix, { ...size, width: 108 }));
  assert.ok(!terrainFits(anchor, matrix, { ...size, height: 108 }));
  assert.ok(!terrainFits(anchor, matrix, { ...size, ratio: 2 }));
});
