import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must, worldIn } from '../../test/support.ts';
import { missingBodies } from '../walk/body-walk.ts';
import { drawable } from './actor-guard.ts';
import { createRainMirror } from './rain-mirror.ts';
import { cullPosedSkin, drawPosedSkins, SKIN_SIGHT } from './skin-sight.ts';

interface Piece {
  readonly root: Group;
  readonly arm: Bone;
  readonly mesh: SkinnedMesh;
}

function piece(count: number = 3): Piece {
  const root: Group = new Group();
  const spine: Bone = new Bone();
  const arm: Bone = new Bone();
  root.add(spine, arm);
  const geometry: BufferGeometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(count * 3), 3);
  const indices = new BufferAttribute(new Uint16Array(count * 4), 4);
  const weights = new BufferAttribute(new Float32Array(count * 4), 4);
  for (let index: number = 0; index < count; index += 1) {
    positions.setXYZ(index, index === 1 ? 0.1 : 0, index === 2 ? 0.1 : 0, 0);
    indices.setXYZW(index, 0, 1, 0, 0);
    weights.setXYZW(index, 0.75, 0.25, 0, 0);
  }
  geometry.setAttribute('position', positions);
  geometry.setAttribute('skinIndex', indices);
  geometry.setAttribute('skinWeight', weights);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.bind(new Skeleton([spine, arm]), new Matrix4());
  root.add(mesh);
  cullPosedSkin(mesh);
  return { root, arm, mesh };
}

function view(camera: PerspectiveCamera | OrthographicCamera): Frustum {
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

function front(): Frustum {
  const camera: OrthographicCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 100);
  camera.position.z = 10;
  return view(camera);
}

void test('mobile checks each current pose including minor joint weights, nonuniform scale and sudden turns', (): void => {
  const { root, arm, mesh } = piece();
  const frame: Frustum = front();
  root.position.set(6, 0, 0);
  root.scale.set(2, 3, 0.5);
  root.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(frame), false);
    arm.position.x = -12;
    root.updateMatrixWorld(true);
    const wrist: Vector3 = mesh.getVertexPosition(0, new Vector3()).applyMatrix4(mesh.matrixWorld);
    assert.equal(frame.containsPoint(wrist), true);
    assert.equal(mesh.intersectsFrustum(frame), true);
    root.rotation.y = Math.PI;
    root.updateMatrixWorld(true);
    assert.equal(mesh.intersectsFrustum(frame), false);
  });
  assert.equal(mesh.intersectsFrustum(frame), true);
});

void test('a raised body off the portrait edge can still contribute to a puddle, and a sunken one only to the eye', (): void => {
  const eye: PerspectiveCamera = new PerspectiveCamera(35, 0.54, 1, 100);
  eye.position.set(0, 7, 9);
  eye.lookAt(0, 0, 0);
  const mirror = createRainMirror(4);
  assert.equal(mirror.aim(eye, 0), true);
  const main: Frustum = view(eye);
  const reflected: Frustum = view(mirror.camera);
  const { root, mesh } = piece();
  root.position.set(2.1, 4, 0);
  root.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(main), false);
    assert.equal(mesh.intersectsFrustum(reflected), true);
    root.position.set(0, -0.5, 0);
    root.updateMatrixWorld(true);
    assert.equal(mesh.intersectsFrustum(reflected), false);
    assert.equal(mesh.intersectsFrustum(main), true);
  });
  mirror.dispose();
});

void test('unexpected morphs, edits or unmeasured vertices always draw and both cameras share one preparation budget', (): void => {
  const { root, mesh } = piece(SKIN_SIGHT.verticesPerFrame + 1);
  const frame: Frustum = front();
  root.position.x = 10;
  root.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    drawPosedSkins((): void => {
      assert.equal(mesh.intersectsFrustum(frame), true);
    });
    assert.equal(mesh.intersectsFrustum(frame), true);
    assert.equal(mesh.intersectsFrustum(frame), true);
  });
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(frame), false);
    mesh.morphTargetInfluences = [1];
    assert.equal(mesh.intersectsFrustum(frame), true);
    mesh.morphTargetInfluences = [0];
    assert.equal(mesh.intersectsFrustum(frame), false);
    mesh.geometry.getAttribute('position').needsUpdate = true;
    assert.equal(mesh.intersectsFrustum(frame), true);
  });
});

void test('the body walk keeps a real off-camera monster and a failed draw leaves other passes untouched', (): void => {
  const monster = must(worldIn(loadContent(), 'keepers_gate', 7).monsters[0], 'gatekeeper');
  const { root, mesh } = piece();
  root.position.set(monster.pos.x, 0, monster.pos.z);
  root.updateMatrixWorld(true);
  const frame: Frustum = front();
  assert.throws((): void => drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(frame), false);
    assert.equal(drawable(root), true);
    assert.deepEqual(missingBodies([monster], [root]), []);
    throw new Error('interrupted');
  }), /interrupted/);
  assert.equal(mesh.intersectsFrustum(frame), true);
  assert.equal(mesh.visible, true);
  assert.equal(root.visible, true);
});
