import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { disposeObject } from './effect-shapes.ts';
import { HAND_JEWEL, quarterHand } from './quarter-hand.ts';

void test('the hand has a pierced counterweight, tapered point and matching highlights above and below', (): void => {
  const mesh = quarterHand(new Color(0xd8b46a));
  mesh.updateMatrixWorld();
  assert.equal(mesh.children.length, 2);
  for (const side of [1, -1]) {
    const surface = (x: number, z: number): number => {
      const ray = new Raycaster(new Vector3(x, side, z), new Vector3(0, -side, 0));
      const hit = ray.intersectObject(mesh, true)[0];
      if (hit === undefined) return 0;
      assert.ok(hit.object instanceof Mesh && hit.object.material instanceof MeshStandardMaterial);
      return hit.object.material.emissiveIntensity;
    };
    assert.equal(surface(0, -0.72), 0);
    assert.ok(surface(0.103, -0.72) > 0);
    assert.ok(surface(0.088, 0.16) > 0);
    assert.equal(surface(0.088, 0.44), 0);
    assert.ok(surface(0, HAND_JEWEL) > surface(0, 0));
    assert.ok(surface(0, 0) > surface(0.088, 0.16));
  }
  disposeObject(mesh);
});
