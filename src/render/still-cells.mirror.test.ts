import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh, Object3D } from 'three';
import { BoxGeometry, DirectionalLight, Group, InstancedMesh, Layers, Matrix4, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { MirrorSight } from '../three-kit/seen-instances.ts';
import type { StillCells } from './still-cells.ts';
import { drawSeenCells, stillCellsIn } from './still-cells.ts';

const LOOK: MeshBasicMaterial = new MeshBasicMaterial();
const UNSEEN: number = 1;

function batch(shape: BoxGeometry, places: readonly Vector3[]): InstancedMesh {
  const mesh: InstancedMesh = new InstancedMesh(shape, LOOK, places.length);
  places.forEach(({ x, y, z }: Vector3, index: number): void => void mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, y, z)));
  mesh.computeBoundingSphere();
  return mesh;
}

function lookingDown(): PerspectiveCamera {
  const viewer: PerspectiveCamera = new PerspectiveCamera(30, 1.5, 1, 220);
  viewer.position.set(0, 12, 14);
  viewer.lookAt(0, 0, 0);
  viewer.layers.enable(UNSEEN);
  viewer.updateMatrixWorld();
  return viewer;
}

function wetAt(level: number): MirrorSight {
  return { level, unseen: UNSEEN };
}

function reflected(joined: Object3D, storm: DirectionalLight, level: number): boolean {
  const viewer: PerspectiveCamera = lookingDown();
  const glass: Layers = new Layers();
  let seen: boolean = false;
  drawSeenCells(viewer, storm, (): void => {
    assert.equal(joined.layers.test(viewer.layers), true);
    seen = joined.layers.test(glass);
  }, wetAt(level));
  return seen;
}

void test('a prop just past the top edge is kept while its reflection is in view', (): void => {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  const still: StillCells = stillCellsIn(level);
  const joined: Object3D = still.hold(batch(new BoxGeometry(), [new Vector3(0, 3, -9.5), new Vector3(0, 0.5, 0)]));
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = false;
  const viewer: PerspectiveCamera = lookingDown();
  const counted = (water?: number): number => {
    let count: number = -1;
    drawSeenCells(viewer, storm, (): void => {
      count = joined instanceof InstancedMesh ? joined.count : -1;
    }, water === undefined ? undefined : wetAt(water));
    return count;
  };
  assert.equal(counted(), 1);
  assert.equal(counted(0), 2);
  assert.equal(counted(-40), 1);
  still.dispose();
});

void test('holding a batch hands back the mesh that is really drawn', (): void => {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  const still: StillCells = stillCellsIn(level);
  const shape: BoxGeometry = new BoxGeometry();
  const first: Mesh = batch(shape, [new Vector3(1, 0, 1)]);
  const second: Mesh = batch(shape, [new Vector3(40, 0, 1)]);
  const drawn: Object3D = still.hold(first);
  assert.ok(drawn === still.hold(second));
  assert.ok(still.children.includes(drawn));
  assert.ok(!still.children.includes(first));
  const group: Group = new Group();
  assert.ok(still.hold(group) === group);
  still.dispose();
});

void test('a prop too low for a puddle to show is left out of the reflection while no taller copy is in view', (): void => {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  const still: StillCells = stillCellsIn(level);
  const slab: BoxGeometry = new BoxGeometry(1, 0.2, 1);
  const joined: Object3D = still.hold(batch(slab, [new Vector3(0, 0.1, 0), new Vector3(60, 2, 0)]));
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = false;
  assert.equal(reflected(joined, storm, 0), false);
  assert.equal(reflected(joined, storm, -1), true);
  still.hold(batch(slab, [new Vector3(1, 0.8, 1)]));
  assert.equal(reflected(joined, storm, 0), true);
  assert.equal(joined.layers.test(new Layers()), true);
  still.dispose();
});

void test('a low prop that casts a shadow stays in the reflection while shadows are drawn, because that draw makes the shadow map', (): void => {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  const still: StillCells = stillCellsIn(level);
  const slabs: InstancedMesh = batch(new BoxGeometry(1, 0.2, 1), [new Vector3(0, 0.1, 0)]);
  slabs.castShadow = true;
  const joined: Object3D = still.hold(slabs);
  const storm: DirectionalLight = new DirectionalLight();
  storm.position.set(4, 10, 3);
  storm.castShadow = true;
  assert.equal(reflected(joined, storm, 0), true);
  storm.castShadow = false;
  assert.equal(reflected(joined, storm, 0), false);
  still.dispose();
});
