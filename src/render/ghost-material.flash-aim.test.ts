import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { aimFlash, GHOST_SHADE } from './ghost-material.ts';

void test('a struck body is lit from the side of the blow and keeps its own colour in that light', (): void => {
  assert.match(GHOST_SHADE, /dot\( normalize\( normal \), \( viewMatrix \* vec4\( uFlashFrom, 0\.0 \) \)\.xyz \)/);
  assert.match(GHOST_SHADE, /mix\( vec3\( 1\.0 \), uGhostTint,/);
});

void test('the flash is aimed from the side and a little above, and at nothing without a blow', (): void => {
  const from: Vector3 = aimFlash(new Vector3(), { x: 0.6, z: 0.8 });
  assert.ok(Math.abs(from.length() - 1) < 1e-9);
  assert.ok(from.y > 0 && from.x > 0 && from.z > from.x);
  assert.equal(aimFlash(from, null).length(), 0);
});
