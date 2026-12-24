import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GeometryGroup, Mesh } from 'three';
import { BufferAttribute, BufferGeometry, Frustum, FrustumArray, MeshBasicMaterial, Plane, Vector3 } from 'three';
import { drained } from '../../sim/work.ts';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { GroundInCells } from './ground-runs.ts';
import { GROUND_RUNS, groundCellsWork, groundInView, groundWhenSeen } from './ground-runs.ts';

type Spot = readonly [number, number];

const DIAGONAL: number = Math.SQRT1_2;

function spot(across: number, along: number): Spot {
  return [(across + along) * DIAGONAL, (along - across) * DIAGONAL];
}

interface Patch {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

function patch(spots: readonly Spot[]): Patch {
  const positions: number[] = spots.flatMap(([x, z]: Spot): number[] => [x, 0, z, x, 0, z + 0.3, x + 0.3, 0, z]);
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(positions.keys()).subarray(0, spots.length * 3) };
}

function ordered(spots: readonly Spot[]): GroundInCells {
  const { positions, indices } = patch(spots);
  return drained(groundCellsWork(positions, indices));
}

function meshOf(spots: readonly Spot[], body: typeof groundInView = groundInView): Mesh {
  const { positions } = patch(spots);
  const { indices, cells } = ordered(spots);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return body(geometry, cells, new MeshBasicMaterial());
}

function side(x: number, y: number, z: number, from: Vector3): Plane {
  return new Plane().setFromNormalAndCoplanarPoint(new Vector3(x, y, z), from);
}

function box(low: Vector3, high: Vector3): Frustum {
  return new Frustum(side(1, 0, 0, low), side(-1, 0, 0, high), side(0, 1, 0, low), side(0, -1, 0, high), side(0, 0, 1, low), side(0, 0, -1, high));
}

function around([x, z]: Spot, reach: number = 1): Frustum {
  return box(new Vector3(x - reach, -1, z - reach), new Vector3(x + reach, 1, z + reach));
}

function runs(mesh: Mesh): readonly (readonly [number, number])[] {
  return mesh.geometry.groups.map((run: GeometryGroup): readonly [number, number] => [run.start, run.count]);
}

const FAR: Spot = spot(0.5, 0.5);
const BESIDE: Spot = spot(GROUND_RUNS.cell + 0.5, 0.5);
const NEAR: Spot = spot(0.5, GROUND_RUNS.strip + 0.5);

void test('triangles are put strip by strip from far to near, cell by cell along a strip, and keep their order inside a cell', (): void => {
  const { indices, cells } = ordered([NEAR, BESIDE, FAR, NEAR, FAR]);
  assert.deepEqual([...indices], [6, 7, 8, 12, 13, 14, 3, 4, 5, 0, 1, 2, 9, 10, 11]);
  assert.deepEqual([...cells.starts], [0, 6, 9, 15]);
});

void test('only the cells in view are drawn, as one run while the gap between them is short', (): void => {
  const mesh: Mesh = meshOf([FAR, BESIDE, NEAR]);
  assert.equal(mesh.intersectsFrustum(around(NEAR)), true);
  assert.deepEqual(runs(mesh), [[6, 3]]);
  assert.equal(mesh.intersectsFrustum(around(FAR, GROUND_RUNS.strip * 4)), true);
  assert.deepEqual(runs(mesh), [[0, 9]]);
  assert.equal(mesh.intersectsFrustum(around(spot(0, -GROUND_RUNS.strip * 4))), false);
  assert.deepEqual(runs(mesh), []);
});

void test('a gap worth a draw call splits the run, and a shorter one is drawn along', (): void => {
  const between = (triangles: number): readonly Spot[] => [FAR, ...Array.from({ length: triangles }, (): Spot => spot(GROUND_RUNS.cell * 40, 0.5)), NEAR];
  const both: Frustum = around(spot(0.5, GROUND_RUNS.strip / 2), GROUND_RUNS.strip);
  const joined: Mesh = meshOf(between(GROUND_RUNS.bridge));
  joined.intersectsFrustum(both);
  assert.deepEqual(runs(joined), [[0, (GROUND_RUNS.bridge + 2) * 3]]);
  const split: Mesh = meshOf(between(GROUND_RUNS.bridge + 1));
  split.intersectsFrustum(both);
  assert.deepEqual(runs(split), [[0, 3], [(GROUND_RUNS.bridge + 2) * 3, 3]]);
});

void test('a moved, turned or stretched mesh is looked for where it stands', (): void => {
  const mesh: Mesh = meshOf([FAR, NEAR]);
  mesh.position.set(100, 5, -40);
  mesh.rotation.y = 0.7;
  mesh.scale.setScalar(2);
  mesh.updateMatrixWorld();
  const at: Vector3 = new Vector3(NEAR[0], 0, NEAR[1]).applyMatrix4(mesh.matrixWorld);
  assert.equal(mesh.intersectsFrustum(box(at.clone().subScalar(1), at.clone().addScalar(1))), true);
  assert.deepEqual(runs(mesh), [[3, 3]]);
  assert.equal(mesh.intersectsFrustum(around(NEAR)), false);
});

void test('the whole ground is drawn before the first look and for several cameras at once', (): void => {
  const mesh: Mesh = meshOf([FAR, NEAR]);
  assert.deepEqual(runs(mesh), [[0, 6]]);
  mesh.intersectsFrustum(around(NEAR));
  assert.equal(mesh.intersectsFrustum(new FrustumArray()), true);
  assert.deepEqual(runs(mesh), [[0, 6]]);
});

void test('ground that keeps its order is drawn whole while a part of it is in view, and not at all otherwise', (): void => {
  const mesh: Mesh = meshOf([FAR, NEAR], groundWhenSeen);
  assert.ok(!Array.isArray(mesh.material));
  assert.equal(mesh.intersectsFrustum(around(NEAR)), true);
  assert.equal(mesh.intersectsFrustum(around(spot(GROUND_RUNS.cell * 3, 0))), false);
  assert.equal(mesh.intersectsFrustum(new FrustumArray()), true);
  assert.deepEqual(runs(mesh), []);
});

void test('three.js still asks a mesh whether it is in view right before it reads the groups to draw', (): void => {
  const project: string = threeFunction(threeSource('renderers', 'WebGLRenderer.js'), 'function projectObject( object, camera, groupOrder, sortObjects )');
  const lines: readonly string[] = ['object.intersectsFrustum( _frustum )', 'const groups = geometry.groups;', 'currentRenderList.push( object, geometry, groupMaterial, groupOrder, _vector4.z, group'];
  assert.deepEqual(missingLines(project, lines), []);
  const mesh: string = project.slice(project.indexOf('object.isMesh || object.isLine'));
  assert.ok(mesh.indexOf('intersectsFrustum') < mesh.indexOf('geometry.groups'));
});
