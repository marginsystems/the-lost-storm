import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, Frustum, InstancedBufferAttribute, InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, Matrix4, MeshStandardMaterial, OrthographicCamera, Raycaster, Vector3 } from 'three';
import { cullStaticProps } from './prop-instances.ts';

function props(): InstancedMesh {
  const xs: number[] = [-10, 0, 1, 10];
  const mesh: InstancedMesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), xs.length);
  xs.forEach((x: number, index: number): void => {
    mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, 0, 0));
  });
  return mesh;
}

function view(x: number, half: number = 2): Frustum {
  const camera: OrthographicCamera = new OrthographicCamera(-half, half, -4, 4, 1, 20);
  camera.position.set(x, 0, 8);
  camera.updateMatrixWorld();
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}

function drawn(mesh: InstancedMesh, camera: Frustum): number[] {
  if (!mesh.intersectsFrustum(camera)) return [];
  return Array.from({ length: mesh.count }, (_: unknown, index: number): number => {
    const matrix: Matrix4 = new Matrix4();
    mesh.getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix).x;
  });
}

void test('mobile scenery keeps the visible instances in order and uploads only changed matrices', (): void => {
  const mesh: InstancedMesh = props();
  cullStaticProps(mesh);
  const all = mesh.boundingSphere?.clone();
  const attribute = mesh.instanceMatrix;
  assert.deepEqual(drawn(mesh, view(0)), [0, 1]);
  const version: number = attribute.version;
  assert.ok(version > 0);
  assert.deepEqual(drawn(mesh, view(0.1)), [0, 1]);
  assert.equal(attribute.version, version);
  assert.deepEqual(drawn(mesh, view(5)), []);
  assert.deepEqual(drawn(mesh, view(10)), [10]);
  assert.deepEqual(drawn(mesh, view(-10)), [-10]);
  assert.deepEqual(drawn(mesh, view(0, 12)), [-10, 0, 1, 10]);
  assert.equal(mesh.instanceMatrix, attribute);
  assert.deepEqual(mesh.boundingSphere, all);
});

void test('a scaled prop crossing the edge survives even when its origin is outside the camera', (): void => {
  const mesh: InstancedMesh = props();
  mesh.setMatrixAt(3, new Matrix4().makeScale(6, 1, 1).setPosition(10, 0, 0));
  mesh.position.x = 20;
  mesh.updateMatrixWorld();
  cullStaticProps(mesh);
  assert.deepEqual(drawn(mesh, view(26)), [10]);
  mesh.position.x = 0;
  mesh.updateMatrixWorld();
  assert.deepEqual(drawn(mesh, view(6)), [10]);
});

void test('raycasts keep original instance ids even for hidden props and leave the draw unchanged', (): void => {
  const mesh: InstancedMesh = props();
  cullStaticProps(mesh);
  assert.deepEqual(drawn(mesh, view(10)), [10]);
  const version: number = mesh.instanceMatrix.version;
  const cast = (x: number): number | undefined => new Raycaster(new Vector3(x, 0, 8), new Vector3(0, 0, -1)).intersectObject(mesh)[0]?.instanceId;
  assert.equal(cast(-10), 0);
  assert.equal(cast(10), 3);
  assert.equal(mesh.count, 1);
  assert.deepEqual(drawn(mesh, view(10)), [10]);
  assert.equal(mesh.instanceMatrix.version, version);
});

void test('shadow casters and props with independent per-instance data stay whole', (): void => {
  const shadow: InstancedMesh = props();
  shadow.castShadow = true;
  const color: InstancedMesh = props();
  color.setColorAt(0, new Color());
  const fade: InstancedMesh = props();
  fade.geometry.setAttribute('fade', new InstancedBufferAttribute(new Float32Array(4), 1));
  const packed: InstancedMesh = props();
  packed.geometry.setAttribute('packed', new InterleavedBufferAttribute(new InstancedInterleavedBuffer(new Float32Array(8), 2), 2, 0));
  for (const mesh of [shadow, color, fade, packed]) {
    cullStaticProps(mesh);
    assert.deepEqual(drawn(mesh, view(0)), [-10, 0, 1, 10]);
  }
  const changed: InstancedMesh = props();
  cullStaticProps(changed);
  assert.deepEqual(drawn(changed, view(0)), [0, 1]);
  changed.castShadow = true;
  assert.deepEqual(drawn(changed, view(0)), [-10, 0, 1, 10]);
});
