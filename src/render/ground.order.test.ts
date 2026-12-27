import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferAttribute, BufferGeometry, Frustum, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { buildDescent, floorOf } from '../../sim/world/descent-path.ts';
import { must, zoneOf } from '../../test/support.ts';
import { FLOOR_DIAL } from './floor-dial.ts';
import { forgeSparks } from './forge-sparks.ts';
import type { GroundBatches, SeenBatch } from './ground.ts';
import { GROUND_ORDER, groundBatches, solidOrder } from './ground.ts';
import { groundWhenSeen } from './ground-runs.ts';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';
import { liftAt } from './terrain-lift.ts';

type Shape = Pick<SeenBatch, 'positions' | 'indices'>;

interface Shaded {
  readonly first: number;
  readonly last: number;
}

interface PinnedShare {
  readonly id: string;
  readonly before: number;
  readonly after: number;
}

const SCREEN = { width: 320, height: 180, near: 1, far: 220, everyCell: 16, percent: 100 } as const;

const PINNED: readonly PinnedShare[] = [
  { id: 'lava_depths', before: 70, after: 59 },
  { id: 'lava_depths_2', before: 69, after: 48 },
  { id: 'lava_depths_3', before: 73, after: 61 },
  { id: 'ledger_hall', before: 87, after: 75 },
  { id: 'ledger_hall_2', before: 81, after: 75 },
  { id: 'ledger_hall_3', before: 91, after: 84 },
];

const content: Content = loadContent();

function screenPoints({ positions }: Shape, view: Matrix4): Float32Array {
  const [xx, xy, , xw, yx, yy, , yw, zx, zy, , zw, ox, oy, , ow] = view.elements;
  const points: Float32Array = new Float32Array(positions.length);
  for (let at: number = 0; at < positions.length; at += 3) {
    const x: number = positions[at] ?? 0;
    const y: number = positions[at + 1] ?? 0;
    const z: number = positions[at + 2] ?? 0;
    const w: number = xw * x + yw * y + zw * z + ow;
    points[at] = ((xx * x + yx * y + zx * z + ox) / w / 2 + 0.5) * SCREEN.width;
    points[at + 1] = ((xy * x + yy * y + zy * z + oy) / w / 2 + 0.5) * SCREEN.height;
    points[at + 2] = w > SCREEN.near ? 1 / w : 0;
  }
  return points;
}

function shade(shape: Shape, view: Matrix4, nearest: Float32Array): number {
  const points: Float32Array = screenPoints(shape, view);
  let shaded: number = 0;
  for (let at: number = 0; at < shape.indices.length; at += 3) {
    const a: number = (shape.indices[at] ?? 0) * 3;
    const b: number = (shape.indices[at + 1] ?? 0) * 3;
    const c: number = (shape.indices[at + 2] ?? 0) * 3;
    const [ax = 0, ay = 0, az = 0] = [points[a], points[a + 1], points[a + 2]];
    const [bx = 0, by = 0, bz = 0] = [points[b], points[b + 1], points[b + 2]];
    const [cx = 0, cy = 0, cz = 0] = [points[c], points[c + 1], points[c + 2]];
    const area: number = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area <= 0 || az * bz * cz === 0) continue;
    const right: number = Math.min(SCREEN.width - 1, Math.floor(Math.max(ax, bx, cx)));
    const top: number = Math.min(SCREEN.height - 1, Math.floor(Math.max(ay, by, cy)));
    for (let row: number = Math.max(0, Math.floor(Math.min(ay, by, cy))); row <= top; row += 1) {
      for (let column: number = Math.max(0, Math.floor(Math.min(ax, bx, cx))); column <= right; column += 1) {
        const x: number = column + 0.5;
        const y: number = row + 0.5;
        const wa: number = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const wb: number = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const wc: number = 1 - wa - wb;
        const near: number = wa * az + wb * bz + wc * cz;
        const pixel: number = row * SCREEN.width + column;
        if (wa < 0 || wb < 0 || wc < 0 || near < (nearest[pixel] ?? 0)) continue;
        nearest[pixel] = near;
        shaded += 1;
      }
    }
  }
  return shaded;
}

function views(zone: ZoneDef): readonly Matrix4[] {
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, SCREEN.width / SCREEN.height, SCREEN.near, SCREEN.far);
  const iso: IsoCamera = createIsoCamera(camera, SCREEN, (): boolean => true);
  const found: Matrix4[] = [];
  for (let row: number = 0; row < zoneRows(zone); row += SCREEN.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += SCREEN.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      iso.snap(x, z, liftAt(zone, x, z));
      camera.updateMatrixWorld();
      found.push(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
  }
  return found;
}

function floorShare(zone: ZoneDef): Shaded {
  const { solid, floor }: GroundBatches = groundBatches(content, zone);
  const shape: Shape = must(floor, zone.id);
  const from: readonly Matrix4[] = views(zone);
  const share = (cliffsFirst: boolean): number => {
    const shaded: number = from.reduce((sum: number, view: Matrix4): number => {
      const nearest: Float32Array = new Float32Array(SCREEN.width * SCREEN.height);
      if (cliffsFirst) for (const batch of solid.values()) shade(batch, view, nearest);
      return sum + shade(shape, view, nearest);
    }, 0);
    return (SCREEN.percent * shaded) / (from.length * SCREEN.width * SCREEN.height);
  };
  return { first: share(false), last: share(true) };
}

for (const { id, before, after } of PINNED) {
  void test(`${id} colours the floor only where the ground around it leaves it in view`, (): void => {
    const { first, last } = floorShare(zoneOf(content, id));
    assert.equal(Math.round(first), before);
    assert.equal(Math.round(last), after);
  });
}

void test('the Stilled Reach path hides most of the basin without losing a visible bank pixel at the fork or the arena', (): void => {
  const id: string = 'still_reach';
  const zone: ZoneDef = buildDescent(content, zoneOf(content, id), { zone: id, pins: [], depth: 5, route: { layout: 2, seed: 23, choices: [] } });
  const path = must(floorOf(zone), 'Descent');
  const fork = must(path.forks[0], 'fork');
  const batches = groundBatches(content, zone);
  const floor = must(batches.floor, 'path');
  const surface: string = must(zone.outside, 'outside').surface;
  const basin = must(batches.solid.get(surface), 'basin');
  assert.ok(solidOrder(true, zone, surface, basin.cells) > GROUND_ORDER.floor);
  const bank = must([...batches.bed.values()][0], 'bank');
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(bank.positions, 3));
  geometry.setIndex(new BufferAttribute(bank.indices, 1));
  const mesh = groundWhenSeen(geometry, must(bank.cells, 'bank cells'), new MeshBasicMaterial());
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, SCREEN.width / SCREEN.height, SCREEN.near, SCREEN.far);
  const iso: IsoCamera = createIsoCamera(camera, SCREEN, (): boolean => true);
  for (const { x, z, share } of [{ x: fork.left, z: fork.cut, share: 0.55 }, { x: path.middle, z: path.arena + 3, share: 0.2 }]) {
    iso.snap(x, z, 0);
    camera.updateMatrixWorld();
    const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const original = new Float32Array(SCREEN.width * SCREEN.height);
    const trimmed = new Float32Array(original.length);
    const before: number = shade(basin, view, original);
    shade(floor, view, original);
    shade(floor, view, trimmed);
    assert.ok(shade(basin, view, trimmed) < before * share);
    assert.deepEqual(trimmed, original);
    assert.ok(mesh.intersectsFrustum(new Frustum().setFromProjectionMatrix(view)));
    const { start, count } = geometry.drawRange;
    const drawn: Shape = { positions: bank.positions, indices: bank.indices.subarray(start, start + count) };
    assert.equal(shade(drawn, view, trimmed), shade(bank, view, original));
    assert.deepEqual(trimmed, original);
  }
});

void test('the floor comes after everything that can hide it, and the plane under the level after the floor', (): void => {
  const order: readonly number[] = [GROUND_ORDER.solid, GROUND_ORDER.floor, GROUND_ORDER.basin, GROUND_ORDER.abyss, GROUND_ORDER.fringe, GROUND_ORDER.overlay, FLOOR_DIAL.order];
  assert.deepEqual(order.toSorted((a: number, b: number): number => a - b), order);
  assert.equal(new Set(order).size, order.length);
  assert.equal(GROUND_ORDER.solid, new Group().renderOrder);
});

void test('cliffs come before a layered floor, and a floor of tiles takes the place of the layered one', (): void => {
  const court: ZoneDef = zoneOf(content, 'ledger_court');
  const hall: ZoneDef = zoneOf(content, 'ledger_hall');
  const [surface, cliff] = must([...groundBatches(content, hall).solid][0], 'cliff');
  assert.equal(solidOrder(true, hall, surface, cliff.cells), GROUND_ORDER.solid);
  assert.equal(solidOrder(false, court, surface, null), GROUND_ORDER.floor);
  assert.equal(groundBatches(content, court).floor, null);
});

void test('the sparks of a forge are added on top of the finished floor', (): void => {
  const root: Group = new Group();
  forgeSparks(root);
  const [sparks] = root.children;
  assert.ok(sparks instanceof InstancedMesh);
  const look: unknown = sparks.material;
  assert.ok(look instanceof MeshBasicMaterial);
  assert.equal(look.transparent, true);
  assert.equal(look.depthWrite, false);
});
