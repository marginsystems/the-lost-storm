import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, OrthographicCamera, Skeleton, SkinnedMesh } from 'three';
import { cullCrowdSkins, drawPosedSkins } from './skin-sight.ts';

void test('Hideout skins follow animated joints at the view edge and leave shadow casters alone', (): void => {
  const root: Group = new Group();
  const arm: Bone = new Bone();
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0]), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0]), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry);
  mesh.frustumCulled = false;
  mesh.bind(new Skeleton([arm]), new Matrix4());
  const shadow: SkinnedMesh = new SkinnedMesh(geometry);
  shadow.castShadow = true;
  shadow.frustumCulled = false;
  root.add(mesh, shadow, arm);
  const camera: OrthographicCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  const frame: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  root.position.x = 3;
  root.updateMatrixWorld(true);
  cullCrowdSkins(root);
  assert.equal(shadow.frustumCulled, false);
  assert.equal(mesh.frustumCulled, true);
  assert.equal(mesh.intersectsFrustum(frame), true);
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(frame), false);
    arm.position.x = -3;
    root.updateMatrixWorld(true);
    assert.equal(mesh.intersectsFrustum(frame), true);
  });
  assert.equal(mesh.visible, true);
  assert.equal(root.visible, true);
});
