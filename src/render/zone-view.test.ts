import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backdropPlane } from './zone-view.ts';

void test('outlying ground continues the terrain UVs in world metres across all four map edges', (): void => {
  const plane = backdropPlane(180, 96);
  plane.rotateX(-Math.PI / 2);
  plane.translate(90, 0, 48);
  const positions = plane.getAttribute('position');
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < positions.count; i++) {
    assert.equal(uv.getX(i), positions.getX(i));
    assert.equal(uv.getY(i), positions.getZ(i));
  }
  plane.dispose();
});
