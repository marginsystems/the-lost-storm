import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Color, Frustum, InstancedBufferAttribute, InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, Matrix4, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { threeFunction, threeSource } from '../../test/three-source-support.ts';
import { CUTAWAY, heroBehind } from './prop-cutaway.ts';
import { cullStaticProps } from './prop-instances.ts';
import { createRainMirror, type RainMirror } from './rain-mirror.ts';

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

void test('switching shadows back on restores all caster matrices even outside the viewer and before the light renders', (): void => {
  const mesh: InstancedMesh = props();
  mesh.castShadow = true;
  const original = mesh.instanceMatrix.array.slice();
  let shadows: boolean = false;
  cullStaticProps(mesh, (): boolean => shadows);
  assert.deepEqual(drawn(mesh, view(10)), [10]);
  const compact: number = mesh.instanceMatrix.version;
  shadows = true;
  assert.deepEqual(drawn(mesh, view(50)), []);
  assert.equal(mesh.count, 4);
  assert.deepEqual(mesh.instanceMatrix.array, original);
  const restored: number = mesh.instanceMatrix.version;
  assert.ok(restored > compact);
  assert.deepEqual(drawn(mesh, view(-10)), [-10, 0, 1, 10]);
  assert.equal(mesh.instanceMatrix.version, restored);
  shadows = false;
  assert.deepEqual(drawn(mesh, view(0)), [0, 1]);
  shadows = true;
  assert.deepEqual(drawn(mesh, view(10)), [-10, 0, 1, 10]);
});

void test('a shadowless mobile view and its rain mirror can each see a different crag in the same batch', (): void => {
  const eye: PerspectiveCamera = new PerspectiveCamera(36, 1, 0.1, 120);
  eye.position.set(0, 10, 10);
  eye.lookAt(0, 0, 0);
  eye.updateMatrixWorld();
  const mirror: RainMirror = createRainMirror(4);
  const mesh: InstancedMesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 2);
  mesh.castShadow = true;
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 6.5, 5));
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(0, 6.5, -5));
  cullStaticProps(mesh, (): boolean => false);
  const visibleZ = (camera: PerspectiveCamera): number => {
    const frustum: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    assert.equal(mesh.intersectsFrustum(frustum), true);
    assert.equal(mesh.count, 1);
    return new Vector3().setFromMatrixPosition(mesh.getMatrixAt(0, new Matrix4())).z;
  };
  try {
    assert.ok(mirror.aim(eye, 0));
    assert.equal(visibleZ(mirror.camera), -5);
    assert.equal(visibleZ(eye), 5);
    assert.equal(visibleZ(mirror.camera), -5);
  } finally {
    mirror.dispose();
  }
});

void test('camera cutaways and picking use all original placements regardless of the previous draw', (): void => {
  const mesh: InstancedMesh = props();
  mesh.castShadow = true;
  mesh.position.y = CUTAWAY.chest;
  mesh.updateMatrixWorld();
  cullStaticProps(mesh, (): boolean => false);
  const behind = (x: number): boolean => heroBehind({ x, z: -4, floor: 0 }, new Vector3(x, CUTAWAY.chest, 8), [mesh]);
  for (const x of [10, -10, 5, 0]) {
    const selected: number[] = drawn(mesh, view(x));
    const version: number = mesh.instanceMatrix.version;
    assert.ok(behind(-10) && behind(10) && behind(0));
    assert.equal(behind(5), false);
    const ray: Raycaster = new Raycaster(new Vector3(10, CUTAWAY.chest, 8), new Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(mesh)[0]?.instanceId, 3);
    assert.equal(mesh.count, selected.length);
    assert.deepEqual(drawn(mesh, view(x)), selected);
    assert.equal(mesh.instanceMatrix.version, version);
  }
  mesh.position.x = 25;
  mesh.updateMatrixWorld();
  assert.equal(behind(10), false);
  assert.equal(behind(35), true);
});

void test('three asks the viewer and the light for visible instances before uploading their matrices', (): void => {
  const project: string = threeFunction(threeSource('renderers', 'WebGLRenderer.js'), 'function projectObject(');
  const shadow: string = threeFunction(threeSource('renderers', 'webgl', 'WebGLShadowMap.js'), 'function renderObject(');
  for (const pass of [project.slice(project.indexOf('object.isMesh || object.isLine')), shadow]) {
    const cull: number = pass.indexOf('object.intersectsFrustum( _frustum )');
    assert.ok(cull >= 0 && cull < pass.indexOf('objects.update( object )'));
  }
});
