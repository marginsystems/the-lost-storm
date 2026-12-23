import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxInView, mapMatrix } from './projection.ts';
import type { MapMatrix } from './projection.ts';

const MATRIX: MapMatrix = mapMatrix({ scale: 4, squash: 0.8, centreX: 100, centreY: 80, focusX: 50, focusZ: 50 });

void test('a piece of the map is drawn only when some of it can be on the screen', (): void => {
  assert.equal(boxInView(MATRIX, { minX: 45, minZ: 45, maxX: 55, maxZ: 55 }, 200, 160), true);
  assert.equal(boxInView(MATRIX, { minX: 0, minZ: 0, maxX: 400, maxZ: 400 }, 200, 160), true);
  assert.equal(boxInView(MATRIX, { minX: 200, minZ: 0, maxX: 216, maxZ: 16 }, 200, 160), false);
  assert.equal(boxInView(MATRIX, { minX: 160, minZ: 160, maxX: 176, maxZ: 176 }, 200, 160), false);
});
