import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh } from 'three';
import { BufferAttribute, BufferGeometry, Frustum, FrustumArray, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { drained } from '../../sim/work.ts';
import { buildDescent, floorOf } from '../../sim/world/descent-path.ts';
import { must, zoneOf } from '../../test/support.ts';
import { GROUND_ORDER, groundBatches, solidOrder } from './ground.ts';
import { entirelyBelow, groundWhenSeen, orderedGroundWork } from './ground-runs.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';

function fromCorners(positions: Float32Array, indices: Uint32Array): Mesh {
  const ordered = drained(orderedGroundWork(positions, indices));
  assert.equal(ordered.indices, indices);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return groundWhenSeen(geometry, ordered.cells, new MeshBasicMaterial());
}

void test('one draw preserves transparent ordering across gaps, a partial tail and a change of camera', (): void => {
  const band: number = 12;
  const positions = new Float32Array([-2, 0, 0, 2, 0, 0, 0, 2, 0, 40, 0, 0, 41, 0, 0, 40, 1, 0]);
  const indices = Uint32Array.from({ length: 3 * band + 3 }, (_: unknown, i: number): number => (Math.floor(i / band) % 2 === 0 ? 3 : 0) + i % 3);
  const mesh: Mesh = fromCorners(positions, indices);
  const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4());
  const { drawRange } = mesh.geometry;
  assert.ok(mesh.intersectsFrustum(view));
  assert.deepEqual(drawRange, { start: band, count: 2 * band + 3 });
  mesh.position.x = -40;
  mesh.updateMatrixWorld();
  assert.ok(mesh.intersectsFrustum(view));
  assert.deepEqual(drawRange, { start: 0, count: 3 * band });
  mesh.position.x = -20;
  mesh.updateMatrixWorld();
  assert.equal(mesh.intersectsFrustum(view), false);
  assert.ok(mesh.intersectsFrustum(new FrustumArray()));
  assert.deepEqual(drawRange, { start: 0, count: Infinity });
  assert.deepEqual(mesh.geometry.groups, []);
});

void test('the Stilled Reach fork and arena keep every visible bank vertex without submitting the whole floor', (): void => {
  const content = loadContent();
  const id: string = 'still_reach';
  const zone: ZoneDef = buildDescent(content, zoneOf(content, id), { zone: id, pins: [], depth: 5, route: { layout: 2, seed: 23, choices: [] } });
  const path = must(floorOf(zone), 'floor');
  const fork = must(path.forks[0], 'first fork');
  const { bed, solid } = groundBatches(content, zone);
  const bank = must([...bed.values()][0], 'outer bank');
  const surface: string = must(zone.outside, 'outside').surface;
  const basin = must(solid.get(surface), 'basin');
  assert.ok(entirelyBelow(basin.cells, zone.floorHeight - 0.5));
  assert.equal(entirelyBelow(bank.cells, zone.floorHeight - 0.5), false);
  assert.equal(solidOrder(true, zone, surface, basin.cells), GROUND_ORDER.basin);
  assert.equal(solidOrder(true, zone, surface, bank.cells), GROUND_ORDER.solid);
  assert.equal(solidOrder(true, zone, surface, null), GROUND_ORDER.solid);
  assert.equal(solidOrder(true, zone, 'other', basin.cells), GROUND_ORDER.solid);
  assert.equal(solidOrder(false, zone, surface, basin.cells), GROUND_ORDER.floor);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(bank.positions, 3));
  geometry.setIndex(new BufferAttribute(bank.indices, 1));
  const mesh: Mesh = groundWhenSeen(geometry, must(bank.cells, 'bank cells'), new MeshBasicMaterial());
  const size = { width: 1728, height: 918 };
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, size.width / size.height, 1, 220);
  const iso = createIsoCamera(camera, size, (): boolean => true);
  const point: Vector3 = new Vector3();
  const views = [zone.playerStart, { x: fork.left, z: fork.cut + 6 }, { x: fork.left, z: fork.cut }, { x: fork.left, z: fork.cut - 5 }, { x: path.middle, z: path.arena + 3 }];
  for (const { x, z } of views) {
    iso.snap(x, z, 0);
    camera.updateMatrixWorld();
    const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    assert.ok(mesh.intersectsFrustum(view));
    const { start, count } = geometry.drawRange;
    assert.ok(count < bank.indices.length / 4);
    for (const [at, vertex] of bank.indices.entries()) {
      if (at >= start && at < start + count) continue;
      if (view.containsPoint(point.fromArray(bank.positions, vertex * 3))) assert.fail(`missing vertex ${vertex} at ${x}, ${z}`);
    }
  }
});
