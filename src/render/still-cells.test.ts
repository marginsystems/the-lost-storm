import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, DirectionalLight, DynamicDrawUsage, Frustum, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import type { SeenShadows } from '../three-kit/seen-shadows.ts';
import { SEEN_SHADOWS, seenShadows } from '../three-kit/seen-shadows.ts';
import { STAGE } from './stage.ts';
import type { StillCells } from './still-cells.ts';
import { drawSeenCells, STILL_CELLS, stillCellsIn } from './still-cells.ts';

const SPREAD = { seed: 29, views: 60, batches: 300, reach: 70 } as const;
const PICTURE = { width: 960, height: 540, shift: 0.5 } as const;
const BOX: BoxGeometry = new BoxGeometry();
const PLAIN: MeshBasicMaterial = new MeshBasicMaterial();

interface Level {
  readonly scene: Scene;
  readonly still: StillCells;
}

interface Lit {
  readonly storm: DirectionalLight;
  readonly viewer: PerspectiveCamera;
}

function random(seed: number): () => number {
  let state: number = seed;
  return (): number => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function level(): Level {
  const scene: Scene = new Scene();
  const group: Group = new Group();
  scene.add(group);
  return { scene, still: stillCellsIn(group) };
}

function batch(places: readonly Vector3[], size: number = 1): InstancedMesh {
  const mesh: InstancedMesh = new InstancedMesh(BOX, PLAIN, places.length);
  places.forEach(({ x, y, z }: Vector3, index: number): void => void mesh.setMatrixAt(index, new Matrix4().makeScale(size, size, size).setPosition(x, y, z)));
  mesh.computeBoundingSphere();
  return mesh;
}

function moving(places: readonly Vector3[], size: number = 1): InstancedMesh {
  const mesh: InstancedMesh = batch(places, size);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return mesh;
}

function lit(light: Vector3, eye: Vector3): Lit {
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = true;
  Object.assign(storm.shadow.camera, { left: -STAGE.shadowExtent, right: STAGE.shadowExtent, top: STAGE.shadowExtent, bottom: -STAGE.shadowExtent, near: 1, far: STAGE.shadowFar }).updateProjectionMatrix();
  storm.position.copy(light);
  storm.updateMatrixWorld();
  storm.target.updateMatrixWorld();
  storm.shadow.updateMatrices(storm);
  const viewer: PerspectiveCamera = new PerspectiveCamera(40, 16 / 9, 1, 220);
  viewer.position.copy(eye);
  viewer.lookAt(0, 0, 0);
  return { storm, viewer };
}

function above(): Lit {
  return lit(new Vector3(STAGE.stormOffsetX, STAGE.stormOffsetY, STAGE.stormOffsetZ), new Vector3(10, 14, 10));
}

function shown(object: Object3D): boolean {
  return object.visible && (object.parent === null || shown(object.parent));
}

function viewOf(viewer: PerspectiveCamera): Frustum {
  return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse));
}

void test('every batch of its own that three would draw for the view or for the shadow map lies in a cell that is shown', (): void => {
  const next: () => number = random(SPREAD.seed);
  const between = (low: number, high: number): number => low + (high - low) * next();
  const { scene, still } = level();
  const batches: readonly InstancedMesh[] = Array.from({ length: SPREAD.batches }, (): InstancedMesh => {
    const at: Vector3 = new Vector3(between(-SPREAD.reach, SPREAD.reach), between(-3, 9), between(-SPREAD.reach, SPREAD.reach));
    return moving([at, at.clone().add(new Vector3(between(-6, 6), 0, between(-6, 6)))], between(0.3, 5));
  });
  for (const mesh of batches) still.hold(mesh);
  scene.updateMatrixWorld();
  const tally: { drawn: number; hidden: number } = { drawn: 0, hidden: 0 };
  for (let round: number = 0; round < SPREAD.views; round += 1) {
    const { storm, viewer } = lit(new Vector3(between(-22, 22), between(8, 30), between(-22, 22)), new Vector3(between(-15, 15), between(6, 20), between(-15, 15)));
    const seen: SeenShadows = seenShadows(storm);
    drawSeenCells(viewer, storm, (): void => seen.during(viewer, (): void => {
      viewer.setViewOffset(PICTURE.width, PICTURE.height, round % 2 === 0 ? PICTURE.shift : -PICTURE.shift, PICTURE.shift, PICTURE.width, PICTURE.height);
      const view: Frustum = viewOf(viewer);
      const shadow: Frustum = storm.shadow.getFrustum();
      for (const mesh of batches) {
        const wanted: boolean = mesh.intersectsFrustum(view) || mesh.intersectsFrustum(shadow);
        if (wanted) tally.drawn += 1;
        if (!shown(mesh)) tally.hidden += 1;
        assert.ok(!wanted || shown(mesh), `round ${round}`);
      }
    }));
  }
  assert.ok(tally.drawn > SPREAD.views * 5, `${tally.drawn} drawn`);
  assert.ok(tally.hidden > (SPREAD.views * SPREAD.batches) / 3, `${tally.hidden} hidden`);
  still.dispose();
});

void test('the margin is wider than half a pixel at the far plane, by which smoothing over frames shifts the picture', (): void => {
  const { viewer } = above();
  const pixel: number = (2 * viewer.far * Math.tan(MathUtils.degToRad(viewer.fov / 2))) / PICTURE.height;
  assert.ok(pixel * PICTURE.shift < SEEN_SHADOWS.spare);
});

void test('without shadows only the view decides', (): void => {
  const { still } = level();
  const { storm, viewer } = above();
  const upLight: InstancedMesh = moving([new Vector3(STAGE.stormOffsetX, STAGE.stormOffsetY, STAGE.stormOffsetZ)]);
  still.hold(upLight);
  const seen: boolean[] = [];
  drawSeenCells(viewer, storm, (): void => void seen.push(shown(upLight)));
  storm.castShadow = false;
  drawSeenCells(viewer, storm, (): void => void seen.push(shown(upLight)));
  assert.deepEqual(seen, [true, false]);
  still.dispose();
});

void test('every cell is visible again after a draw, and after one that failed', (): void => {
  const { still } = level();
  const { storm, viewer } = above();
  const far: InstancedMesh = moving([new Vector3(300, 0, 300)]);
  still.hold(far);
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(far), false));
  assert.equal(shown(far), true);
  assert.throws((): void => drawSeenCells(viewer, storm, (): never => {
    throw new Error('lost');
  }), /lost/);
  assert.equal(shown(far), true);
  still.dispose();
});

void test('a batch as wide as a level and one that is never culled stay outside the cells', (): void => {
  const { still } = level();
  const { storm, viewer } = above();
  const wide: InstancedMesh = moving([new Vector3(300, 0, 300), new Vector3(300 + STILL_CELLS.widest * 3, 0, 300)]);
  const always: InstancedMesh = moving([new Vector3(300, 0, 300)]);
  always.frustumCulled = false;
  still.hold(wide);
  still.hold(always);
  assert.deepEqual([wide.parent, always.parent], [still, still]);
  drawSeenCells(viewer, storm, (): void => assert.deepEqual([shown(wide), shown(always)], [true, true]));
  still.dispose();
});

void test('a batch that arrives late widens its cell and is placed by the next update', (): void => {
  const { scene, still } = level();
  const { storm, viewer } = above();
  const first: InstancedMesh = moving([new Vector3(39, 0, 39)]);
  still.hold(first);
  scene.updateMatrixWorld();
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(first), false));
  const late: InstancedMesh = moving([new Vector3(2, 0, 2), new Vector3(39, 0, 39)]);
  late.position.set(0, 0.5, 0);
  still.hold(late);
  scene.updateMatrixWorld();
  assert.equal(new Vector3().setFromMatrixPosition(late.matrixWorld).y, 0.5);
  assert.equal(late.parent, first.parent);
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(first), true));
  still.dispose();
});

void test('a thing of several parts is held as a whole, wherever its parts stand', (): void => {
  const { scene, still } = level();
  const { storm, viewer } = above();
  const cache: Group = new Group();
  const shard: Mesh = new Mesh(BOX, PLAIN);
  cache.position.set(300, 0, 300);
  shard.position.set(-299, 0, -299);
  cache.add(shard);
  const bare: Group = new Group();
  still.hold(cache);
  still.hold(bare);
  scene.updateMatrixWorld();
  assert.deepEqual(new Vector3().setFromMatrixPosition(shard.matrixWorld).toArray(), [1, 0, 1]);
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(shard), true));
  assert.equal(bare.parent, still);
  cache.visible = false;
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(shard), false));
  assert.equal(cache.visible, false);
  still.dispose();
});

void test('a level that is disposed frees its batches and is no longer looked at', (): void => {
  const { still } = level();
  const { storm, viewer } = above();
  const far: InstancedMesh = moving([new Vector3(300, 0, 300)]);
  const freed: string[] = [];
  far.addEventListener('dispose', (): void => void freed.push('batch'));
  still.hold(far);
  still.dispose();
  assert.deepEqual(freed, ['batch']);
  drawSeenCells(viewer, storm, (): void => assert.equal(shown(far), true));
});

void test('batches of one look all over a level are one draw of the pieces in view, and leave the scene themselves', (): void => {
  const { scene, still } = level();
  const { storm, viewer } = above();
  const near: InstancedMesh = batch([new Vector3(0, 0, 0), new Vector3(3, 0, 3)]);
  const far: InstancedMesh = batch([new Vector3(300, 0, 300)]);
  const other: InstancedMesh = batch([new Vector3(1, 0, 1)]);
  other.receiveShadow = true;
  for (const mesh of [near, far, other]) still.hold(mesh);
  const drawnNow = (): number[] => still.children.flatMap((child: Object3D): number[] => (child instanceof InstancedMesh && child.visible ? [child.count] : []));
  assert.deepEqual([near.parent, far.parent, other.parent], [null, null, null]);
  scene.updateMatrixWorld();
  drawSeenCells(viewer, storm, (): void => assert.deepEqual(drawnNow(), [2, 1]));
  still.hold(batch([new Vector3(-2, 0, -2)]));
  drawSeenCells(viewer, storm, (): void => assert.deepEqual(drawnNow(), [3, 1]));
  assert.equal(still.children.length, 2);
  still.dispose();
});

void test('a level that is not in the scene is not worked on', (): void => {
  const still: StillCells = stillCellsIn(new Group());
  const { storm, viewer } = above();
  still.hold(batch([new Vector3(300, 0, 300), new Vector3(306, 0, 300)]));
  const [joined]: readonly Object3D[] = still.children;
  assert.ok(joined instanceof InstancedMesh);
  drawSeenCells(viewer, storm, (): void => assert.deepEqual([joined.visible, joined.count], [true, 2]));
  still.dispose();
});

void test('three still skips everything under a hidden group, for the view and for the shadow map', (): void => {
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['if ( object.visible === false ) return;', 'projectObject( children[ i ], camera, groupOrder, sortObjects );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLShadowMap.js'), ['if ( object.visible === false ) return;', 'renderObject( children[ i ], camera, shadowCamera, light, type );']), []);
});
