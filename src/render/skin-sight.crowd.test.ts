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

function cape(): SkinnedMesh {
  const cloth: BufferGeometry = new BufferGeometry();
  cloth.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0]), 3));
  cloth.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4), 4));
  cloth.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0]), 4));
  cloth.morphTargetsRelative = true;
  cloth.morphAttributes.position = [
    new BufferAttribute(new Float32Array([0.4, 0, 0]), 3),
    new BufferAttribute(new Float32Array([-0.2, 0, 0]), 3),
  ];
  const piece: SkinnedMesh = new SkinnedMesh(cloth);
  piece.name = 'mantle_leather';
  piece.castShadow = true;
  piece.frustumCulled = false;
  const arm: Bone = new Bone();
  piece.add(arm);
  piece.bind(new Skeleton([arm]), new Matrix4());
  cullCrowdSkins(piece);
  return piece;
}

function around(x: number): Frustum {
  return new Frustum().setFromProjectionMatrix(new Matrix4().makeOrthographic(x - 1, x + 1, 1, -1, -10, 10));
}

void test('coat sway combines signed motion before skinning and each camera retains its own silhouettes', (): void => {
  const piece: SkinnedMesh = cape();
  piece.morphTargetInfluences = [-1, 1];
  const eye: Frustum = around(0);
  const reflected: Frustum = around(3);
  const shadow: Frustum = around(4);
  drawPosedSkins((): void => {
    piece.position.x = 3;
    piece.updateMatrixWorld(true);
    assert.equal(piece.intersectsFrustum(eye), false);
    assert.equal(piece.intersectsFrustum(reflected), true);
    assert.equal(piece.intersectsFrustum(shadow), true);
    assert.equal(piece.intersectsFrustum(eye), false);
    piece.position.x = 1.55;
    piece.updateMatrixWorld(true);
    assert.equal(piece.intersectsFrustum(eye), true);
    assert.equal(piece.intersectsFrustum(shadow), false);
    piece.morphTargetInfluences = [1.1, 0];
    assert.equal(piece.intersectsFrustum(shadow), true);
    piece.morphTargetInfluences = [0, 0];
    assert.equal(piece.intersectsFrustum(shadow), false);
    const delta = piece.geometry.morphAttributes.position?.[0];
    assert.ok(delta);
    delta.needsUpdate = true;
    assert.equal(piece.intersectsFrustum(shadow), true);
  });
  assert.equal(piece.intersectsFrustum(eye), true);
});

void test('a visitor accessory can move offscreen while its pivot remains inside the edge', (): void => {
  const piece: SkinnedMesh = cape();
  const bone = piece.skeleton.bones[0];
  assert.ok(bone);
  piece.position.x = 0.98;
  bone.position.x = 1;
  piece.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    assert.equal(piece.intersectsFrustum(around(0)), false);
    bone.position.x = -1;
    piece.updateMatrixWorld(true);
    assert.equal(piece.intersectsFrustum(around(0)), true);
  });
});
