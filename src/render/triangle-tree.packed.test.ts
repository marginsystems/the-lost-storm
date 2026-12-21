import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, Mesh, Raycaster, Vector3 } from 'three';
import { meshBlocks, TRIANGLE_TREE } from './triangle-tree.ts';

void test('uneven leaf splits preserve hits narrower than a single precision coordinate', (): void => {
  const count: number = TRIANGLE_TREE.leafSize * 4 + 1;
  const points: number[] = [];
  const width: number = 1e-9;
  for (let x: number = 1; x <= count; x += 1) points.push(x, 0, 0, x + width, 0, 0, x, 1, 0);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float64Array(points), 3));
  const mesh: Mesh = new Mesh(geometry);
  const ray: Raycaster = new Raycaster(new Vector3(), new Vector3(0, 0, -1));
  for (let x: number = 1; x <= count; x += 1) {
    ray.ray.origin.set(x + width / 2, 0.25, 1);
    assert.equal(meshBlocks(mesh, ray, []), true);
    ray.ray.origin.x = x + width * 2;
    assert.equal(meshBlocks(mesh, ray, []), false);
  }
  geometry.setDrawRange(0, 0);
  ray.ray.origin.x = count + width / 2;
  assert.equal(meshBlocks(mesh, ray, []), false);
});
