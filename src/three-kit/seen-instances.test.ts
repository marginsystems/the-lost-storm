import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry, Material, Plane } from 'three';
import { BoxGeometry, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import type { InstanceSight } from './seen-instances.ts';
import { joinsAlike, lookKey, SeenInstances, sightReaches } from './seen-instances.ts';

const BOX: BoxGeometry = new BoxGeometry();
const PLAIN: MeshBasicMaterial = new MeshBasicMaterial();
const STILL: Vector3 = new Vector3();
const SPREAD = { seed: 41, rounds: 40, patches: 60, places: 9, reach: 90 } as const;

function random(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function batch(places: readonly Vector3[], geometry: BufferGeometry = BOX, material: Material = PLAIN): InstancedMesh {
  const mesh: InstancedMesh = new InstancedMesh(geometry, material, places.length);
  places.forEach(({ x, y, z }: Vector3, index: number): void => void mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, y, z)));
  return mesh;
}

function looking(x: number, z: number): PerspectiveCamera {
  const camera: PerspectiveCamera = new PerspectiveCamera(40, 16 / 9, 1, 220);
  camera.position.set(x + 10, 14, z + 10);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  return camera;
}

function sightFrom(camera: PerspectiveCamera, shade: readonly Plane[] | null = null, along: Vector3 = STILL): InstanceSight {
  const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  return { view: view.planes, shade, along, ahead: camera.getWorldDirection(new Vector3()) };
}

function drawn(mesh: InstancedMesh): Vector3[] {
  const matrix: Matrix4 = new Matrix4();
  return Array.from({ length: mesh.visible ? mesh.count : 0 }, (_: unknown, index: number): Vector3 => {
    mesh.getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

function named(places: readonly Vector3[]): string[] {
  return places.map(({ x, y, z }: Vector3): string => [x, y, z].map((value: number): string => Math.fround(value).toFixed(3)).join(',')).toSorted();
}

function boxReach(at: Vector3): Sphere {
  return new Sphere(at, Math.sqrt(3) / 2);
}

void test('it draws every piece that reaches the view and only those, wherever the camera goes', (): void => {
  const next: () => number = random(SPREAD.seed);
  const between = (low: number, high: number): number => low + (high - low) * next();
  const around = ({ x, z }: Vector3): Vector3 => new Vector3(x + between(-8, 8), between(-1, 4), z + between(-8, 8));
  const patches: readonly (readonly Vector3[])[] = Array.from({ length: SPREAD.patches }, (): readonly Vector3[] => {
    const at: Vector3 = new Vector3(between(-SPREAD.reach, SPREAD.reach), 0, between(-SPREAD.reach, SPREAD.reach));
    return Array.from({ length: SPREAD.places }, (): Vector3 => around(at));
  });
  const [first, ...others]: readonly InstancedMesh[] = patches.map((places: readonly Vector3[]): InstancedMesh => batch(places));
  assert.ok(first !== undefined);
  const joined: SeenInstances = new SeenInstances(first);
  for (const other of others) joined.gather(other);
  const all: readonly Vector3[] = patches.flat();
  let most: number = 0;
  for (let round: number = 0; round < SPREAD.rounds; round += 1) {
    const sight: InstanceSight = sightFrom(looking(between(-60, 60), between(-60, 60)));
    joined.narrow(sight);
    assert.deepEqual(named(drawn(joined)), named(all.filter((at: Vector3): boolean => sightReaches(boxReach(at), sight))), `round ${round}`);
    most = Math.max(most, joined.count);
  }
  assert.ok(most > 0 && most < all.length / 2, `${most} of ${all.length}`);
});

void test('a piece out of view whose shadow reaches the view is drawn, unless it casts none', (): void => {
  const camera: PerspectiveCamera = looking(0, 0);
  const beside: Vector3 = new Vector3(60, 0, -60);
  const planes: readonly Plane[] = sightFrom(camera).view;
  const along: Vector3 = new Vector3(-1, 0, 1).normalize();
  for (const casts of [true, false]) {
    const source: InstancedMesh = batch([beside]);
    source.castShadow = casts;
    const joined: SeenInstances = new SeenInstances(source);
    joined.narrow(sightFrom(camera));
    assert.equal(joined.visible, false);
    joined.narrow(sightFrom(camera, planes, along));
    assert.equal(joined.visible, casts);
  }
});

void test('solid pieces are drawn nearest first and see-through ones farthest first', (): void => {
  const camera: PerspectiveCamera = looking(0, 0);
  const places: readonly Vector3[] = [new Vector3(2, 0, 2), new Vector3(-4, 0, -4), new Vector3(4, 0, 4), new Vector3(-1, 0, -1)];
  const nearestFirst: readonly string[] = ['4', '2', '-1', '-4'];
  const order = (material: Material): string[] => {
    const joined: SeenInstances = new SeenInstances(batch(places, BOX, material));
    joined.narrow(sightFrom(camera));
    return drawn(joined).map(({ x }: Vector3): string => String(x));
  };
  assert.deepEqual(order(PLAIN), nearestFirst);
  assert.deepEqual(order(new MeshBasicMaterial({ transparent: true })), nearestFirst.toReversed());
});

void test('a view with the same pieces sends nothing, and one with others sends only the places that changed', (): void => {
  const joined: SeenInstances = new SeenInstances(batch([new Vector3(4, 0, 4), new Vector3(0, 0, 0), new Vector3(-4, 0, -4), new Vector3(-90, 0, -90)]));
  joined.narrow(sightFrom(looking(0, 0)));
  const settled: number = joined.instanceMatrix.version;
  joined.widen();
  joined.narrow(sightFrom(looking(0, 0)));
  joined.narrow(sightFrom(looking(0.1, 0.1)));
  assert.equal(joined.instanceMatrix.version, settled);
  assert.equal(joined.count, 3);
  for (const there of [looking(-90, -90), looking(0, 0)]) {
    joined.instanceMatrix.clearUpdateRanges();
    joined.narrow(sightFrom(there));
    assert.deepEqual(joined.instanceMatrix.updateRanges, [{ start: 0, count: 16 }]);
  }
  assert.equal(joined.instanceMatrix.version, settled + 2);
  assert.deepEqual(drawn(joined).map(({ x }: Vector3): number => x), [4, 0, -4]);
});

void test('changes that were not sent yet wait as one range that covers them all', (): void => {
  const places: readonly Vector3[] = Array.from({ length: 30 }, (_: unknown, index: number): Vector3 => new Vector3(index * 6, 0, index * 6));
  const joined: SeenInstances = new SeenInstances(batch(places));
  for (let step: number = 0; step < 25; step += 1) joined.narrow(sightFrom(looking(step * 6, step * 6)));
  assert.equal(joined.instanceMatrix.updateRanges.length, 1);
  const range: { readonly start: number; readonly count: number } | undefined = joined.instanceMatrix.updateRanges[0];
  assert.ok(range !== undefined && range.start === 0 && range.count >= joined.count * 16);
});

void test('a piece that arrives late is drawn from the next frame on, and the buffer it outgrew is given back', (): void => {
  const camera: PerspectiveCamera = looking(0, 0);
  const joined: SeenInstances = new SeenInstances(batch([new Vector3(0, 0, 0)]));
  joined.narrow(sightFrom(camera));
  assert.equal(joined.count, 1);
  let given: number = 0;
  joined.addEventListener('dispose', (): void => {
    given += 1;
  });
  joined.gather(batch([new Vector3(1, 0, 1), new Vector3(2, 0, 2)]));
  joined.narrow(sightFrom(camera));
  assert.equal(joined.count, 3);
  assert.equal(given, 1);
  joined.narrow(sightFrom(camera));
  assert.equal(given, 1);
});

void test('before its first frame and between frames it stands ready to be warmed with a real piece', (): void => {
  const joined: SeenInstances = new SeenInstances(batch([new Vector3(300, 0, 300), new Vector3(306, 0, 300)]));
  assert.deepEqual([joined.visible, joined.count], [true, 2]);
  joined.narrow(sightFrom(looking(0, 0)));
  assert.deepEqual([joined.visible, joined.count], [false, 0]);
  joined.widen();
  assert.deepEqual([joined.visible, joined.count], [true, 1]);
  assert.deepEqual(named(drawn(joined)), ['306.000,0.000,300.000']);
});

void test('only plain standing batches are joined, and only with their own look', (): void => {
  const base: InstancedMesh = batch([STILL]);
  assert.equal(joinsAlike(base), true);
  const floating: InstancedMesh = batch([STILL]);
  floating.instanceMatrix.setUsage(DynamicDrawUsage);
  const always: InstancedMesh = batch([STILL]);
  always.frustumCulled = false;
  const tinted: InstancedMesh = batch([STILL]);
  tinted.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3);
  const fading: BoxGeometry = new BoxGeometry();
  fading.setAttribute('fade', new InstancedBufferAttribute(new Float32Array(1), 1));
  for (const own of [floating, always, tinted, batch([STILL], fading), batch([])]) assert.equal(joinsAlike(own), false);
  const casting: InstancedMesh = batch([STILL]);
  casting.castShadow = true;
  const later: InstancedMesh = batch([STILL]);
  later.renderOrder = 2;
  const keys: readonly string[] = [base, casting, later, batch([STILL], new BoxGeometry()), batch([STILL], BOX, new MeshBasicMaterial())].map(lookKey);
  assert.equal(new Set<string>(keys).size, keys.length);
  assert.equal(lookKey(batch([new Vector3(5, 0, 5)])), lookKey(base));
});

void test('three still updates instance places by range, gives them back on dispose and skips an empty count', (): void => {
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLObjects.js'), ['attributes.update( object.instanceMatrix, gl.ARRAY_BUFFER );', "instancedMesh.removeEventListener( 'dispose', onInstancedMeshDispose );", 'attributes.remove( instancedMesh.instanceMatrix );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLAttributes.js'), ['if ( updateRanges.length === 0 ) {', 'attribute.clearUpdateRanges();']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLIndexedBufferRenderer.js'), ['if ( primcount === 0 ) return;']), []);
});
