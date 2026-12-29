import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must, zoneOf } from '../../test/support.ts';
import { groundBatches } from './ground.ts';
import { groundWhenSeen } from './ground-runs.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';

void test('the Hall trims its transparent paving in place without clipping the visible ends in portrait', (): void => {
  const content = loadContent();
  const zone = zoneOf(content, 'hall_of_time');
  const { fringe, overlay } = groundBatches(content, zone);
  const size = { width: 470, height: 847 };
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, size.width / size.height, 1, 220);
  const iso = createIsoCamera(camera, size, (): boolean => true);
  const point: Vector3 = new Vector3();
  let trimmed: number = 0;
  for (const layer of [...fringe.values(), ...overlay.values()]) {
    if (layer.cells === null) continue;
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(layer.positions, 3));
    geometry.setIndex(new BufferAttribute(layer.indices, 1));
    const mesh = groundWhenSeen(geometry, layer.cells, new MeshBasicMaterial());
    for (const x of [26, 34, 22]) {
      iso.snap(x, 30, 0);
      camera.updateMatrixWorld();
      const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const shown: boolean = mesh.intersectsFrustum(view);
      const { start, count } = geometry.drawRange;
      if (shown && count < layer.indices.length) trimmed += 1;
      for (const [at, vertex] of layer.indices.entries()) {
        if (shown && at >= start && at < start + count) continue;
        assert.equal(view.containsPoint(point.fromArray(layer.positions, vertex * 3)), false);
      }
      assert.equal(must(geometry.index, 'index').array, layer.indices);
      assert.deepEqual(geometry.groups, []);
    }
  }
  assert.ok(trimmed > 0);
});
