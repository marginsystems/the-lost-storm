import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Frustum, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { cullFixedProps, cullStaticProps } from './prop-instances.ts';

function posts(): InstancedMesh {
  const mesh: InstancedMesh = new InstancedMesh(new BoxGeometry(1, 10, 1), new MeshStandardMaterial(), 2);
  mesh.castShadow = true;
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(-4, 0, 0));
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(4, 0, 0));
  mesh.computeBoundingSphere();
  return mesh;
}

function view(x: number): Frustum {
  return new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(x - 1, x + 1, 1, -1, -10, 10));
}

void test('a camera between posts skips the batch while a mirror and shadow view keep both placements', (): void => {
  const mesh: InstancedMesh = posts();
  const version: number = mesh.instanceMatrix.version;
  assert.equal(mesh.intersectsFrustum(view(0)), true);
  cullFixedProps(mesh);
  assert.equal(mesh.intersectsFrustum(view(0)), false);
  assert.equal(mesh.intersectsFrustum(view(-4)), true);
  assert.equal(mesh.intersectsFrustum(view(4)), true);
  assert.equal(mesh.intersectsFrustum(view(0)), false);
  assert.equal(mesh.count, 2);
  assert.equal(mesh.instanceMatrix.version, version);
});

void test('world transforms and contacts on a frustum edge stay visible and changed buffers bypass old boxes', (): void => {
  const mesh: InstancedMesh = posts();
  cullFixedProps(mesh);
  mesh.position.x = 10;
  mesh.scale.x = 2;
  mesh.updateMatrixWorld();
  assert.equal(mesh.intersectsFrustum(view(0)), true);
  assert.equal(mesh.intersectsFrustum(view(10)), false);
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(100, 0, 0));
  mesh.instanceMatrix.needsUpdate = true;
  assert.equal(mesh.intersectsFrustum(view(210)), true);
});

void test('fixed bounds never replace instance compaction', (): void => {
  const mesh: InstancedMesh = posts();
  mesh.castShadow = false;
  cullStaticProps(mesh);
  cullFixedProps(mesh);
  assert.equal(mesh.intersectsFrustum(view(-4)), true);
  assert.equal(mesh.count, 1);
});
