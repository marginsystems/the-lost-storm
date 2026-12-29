import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, OrthographicCamera, PerspectiveCamera, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { cullPosedSkin, drawPosedSkins, SKIN_SIGHT } from './skin-sight.ts';

interface Sleeve {
  readonly root: Group;
  readonly arm: Bone;
  readonly mesh: SkinnedMesh;
}

function sleeve(count: number): Sleeve {
  const root: Group = new Group();
  const arm: Bone = new Bone();
  const geometry: BufferGeometry = new BufferGeometry();
  const positions: BufferAttribute = new BufferAttribute(new Float32Array(count * 3), 3);
  const weights: BufferAttribute = new BufferAttribute(new Float32Array(count * 4), 4);
  for (let i: number = 0; i < count; i += 1) {
    positions.setXYZ(i, i % 3 === 1 ? 0.1 : 0, i % 3 === 2 ? 0.1 : 0, 0);
    weights.setX(i, 1);
  }
  geometry.setAttribute('position', positions);
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute('skinWeight', weights);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry);
  mesh.bind(new Skeleton([arm]), new Matrix4());
  root.add(mesh, arm);
  cullPosedSkin(mesh);
  return { root, arm, mesh };
}

function frame(): Frustum {
  return new Frustum().setFromProjectionMatrix(new OrthographicCamera(-4, 4, 4, -4, 1, 100).projectionMatrix);
}

void test('the pivot can stay in view as a dense sleeve swings out and back through each screen edge', (): void => {
  const view: Frustum = frame();
  const { root, arm, mesh } = sleeve(SKIN_SIGHT.denseVertices);
  drawPosedSkins((): void => {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      root.position.set(x * 3.9, y * 3.9, -10);
      assert.ok(view.containsPoint(root.position));
      arm.position.set(x * 0.5, y * 0.5, 0);
      root.updateMatrixWorld(true);
      assert.equal(mesh.intersectsFrustum(view), false);
      arm.position.set(-x * 0.5, -y * 0.5, 0);
      root.updateMatrixWorld(true);
      assert.equal(mesh.intersectsFrustum(view), true);
    }
  });
});

void test('small pieces and dense interior pivots at the near plane leave the whole pose budget for the edge', (): void => {
  const view: Frustum = frame();
  const small: Sleeve = sleeve(SKIN_SIGHT.denseVertices - 1);
  const middle: Sleeve = sleeve(SKIN_SIGHT.denseVertices);
  const edge: Sleeve = sleeve(SKIN_SIGHT.verticesPerFrame);
  for (const piece of [small, middle, edge]) {
    piece.root.position.set(piece === middle ? 0 : 3.9, 0, -1);
    piece.arm.position.x = 5;
    piece.root.updateMatrixWorld(true);
  }
  drawPosedSkins((): void => {
    assert.equal(small.mesh.intersectsFrustum(view), true);
    assert.equal(middle.mesh.intersectsFrustum(view), true);
    assert.equal(edge.mesh.intersectsFrustum(view), false);
  });
});

void test('a dense sleeve stays visible during measurement and when only its innermost vertices enter a portrait view', (): void => {
  const camera: PerspectiveCamera = new PerspectiveCamera(90, 0.5, 1, 100);
  const view: Frustum = new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const { root, arm, mesh } = sleeve(SKIN_SIGHT.verticesPerFrame + 1);
  root.position.set(4.9, 0, -10);
  arm.position.x = 0.5;
  root.updateMatrixWorld(true);
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(view), true);
    assert.equal(mesh.intersectsFrustum(view), true);
  });
  drawPosedSkins((): void => {
    assert.equal(mesh.intersectsFrustum(view), false);
    arm.position.x = 0.09;
    root.updateMatrixWorld(true);
    assert.ok(view.containsPoint(mesh.getVertexPosition(0, new Vector3()).applyMatrix4(mesh.matrixWorld)));
    assert.equal(view.containsPoint(mesh.getVertexPosition(1, new Vector3()).applyMatrix4(mesh.matrixWorld)), false);
    assert.equal(mesh.intersectsFrustum(view), true);
  });
});
