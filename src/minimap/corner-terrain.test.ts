import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CORNER_TERRAIN, terrainAnchor, terrainFits } from './corner-terrain.ts';
import { mapMatrix, toMap } from './projection.ts';
import type { MapMatrix } from './projection.ts';

const size = { width: 112, height: 112, ratio: 3 } as const;
const frame = { scale: 3, squash: 0.7, centreX: 56, centreY: 56, focusX: 20, focusZ: 30 } as const;

void test('refreshing a moving map keeps the same terrain pixel grid without rounding player movement', (): void => {
  for (const ratio of [2, 2.625, 3]) {
    const start: MapMatrix = terrainAnchor(mapMatrix(frame), ratio);
    for (const x of [18.035, 19.999, 20.001, 21.075, 24.42]) {
      const camera: MapMatrix = mapMatrix({ ...frame, focusX: x });
      const rebuilt: MapMatrix = terrainAnchor(camera, ratio);
      for (const axis of ['e', 'f'] as const) {
        const pixels: number = (rebuilt[axis] - start[axis]) * ratio;
        assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-9);
        assert.ok(Math.abs(rebuilt[axis] - camera[axis]) * ratio <= 0.5 + 1e-9);
      }
      const player = toMap(rebuilt, x, frame.focusZ);
      assert.ok(Math.abs(player.x - (rebuilt.e - camera.e) - frame.centreX) < 1e-9);
      assert.ok(Math.abs(player.y - (rebuilt.f - camera.f) - frame.centreY) < 1e-9);
    }
  }
});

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
