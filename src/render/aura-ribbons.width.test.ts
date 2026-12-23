import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AURA_RIBBON_VERTEX, AURA_RIBBONS } from './aura-ribbons.ts';
import { CAMERA } from './iso-camera.ts';

const SCREEN = { height: 968, leastPixels: 2 } as const;

void test('a ribbon turns its flat side to the camera, so it never thins to a wire at the sides', (): void => {
  assert.match(AURA_RIBBON_VERTEX, /cross\(along, toEye\)/);
});

void test('the thin end of a ribbon stays at least two pixels a side and dims instead of breaking into dots', (): void => {
  const pixel: number = (2 * Math.tan((CAMERA.fov * Math.PI) / 360)) / SCREEN.height;
  assert.ok(AURA_RIBBONS.leastWidth / pixel >= SCREEN.leastPixels);
  assert.match(AURA_RIBBON_VERTEX, /uStrength \* width \/ seen/);
});
