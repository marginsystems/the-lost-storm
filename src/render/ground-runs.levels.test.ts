import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GeometryGroup, Mesh } from 'three';
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { must, zoneOf } from '../../test/support.ts';
import type { SeenBatch } from './ground.ts';
import { groundBatches } from './ground.ts';
import { GROUND_RUNS, groundInView, groundWhenSeen } from './ground-runs.ts';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';
import { liftAt } from './terrain-lift.ts';

interface Pinned {
  readonly id: string;
  readonly whole: number;
  readonly drawn: number;
  readonly draws: number;
}

interface Layer {
  readonly name: string;
  readonly batch: SeenBatch;
  readonly mesh: Mesh;
}

const PINNED: readonly Pinned[] = [
  { id: 'lava_depths', whole: 232_220, drawn: 7300, draws: 3.6 },
  { id: 'lava_depths_2', whole: 220_544, drawn: 10_900, draws: 4.4 },
  { id: 'lava_depths_3', whole: 214_636, drawn: 9500, draws: 4.7 },
  { id: 'ledger_hall', whole: 79_362, drawn: 3600, draws: 2.9 },
  { id: 'ledger_hall_2', whole: 92_602, drawn: 3400, draws: 2.5 },
  { id: 'ledger_hall_3', whole: 76_832, drawn: 3300, draws: 2.7 },
];

const VIEW = { width: 1920, height: 1080, near: 1, far: 220, everyCell: 4, checkedView: 40 } as const;

const content: Content = loadContent();

function layersOf(zone: ZoneDef): readonly Layer[] {
  const { solid, bed } = groundBatches(content, zone);
  const made = (layer: string, body: typeof groundInView): ((entry: readonly [string, SeenBatch]) => Layer) => ([surface, batch]: readonly [string, SeenBatch]): Layer => {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(batch.positions, 3));
    geometry.setIndex(new BufferAttribute(batch.indices, 1));
    return { name: `${zone.id} ${layer} ${surface}`, batch, mesh: body(geometry, must(batch.cells, surface), new MeshBasicMaterial()) };
  };
  return [...[...solid].map(made('solid', groundInView)), ...[...bed].map(made('bed', groundWhenSeen))];
}

function frustums(zone: ZoneDef): readonly Frustum[] {
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, VIEW.width / VIEW.height, VIEW.near, VIEW.far);
  const iso: IsoCamera = createIsoCamera(camera, VIEW, (): boolean => true);
  const found: Frustum[] = [];
  for (let row: number = 0; row < zoneRows(zone); row += VIEW.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += VIEW.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      iso.snap(x, z, liftAt(zone, x, z));
      camera.updateMatrixWorld();
      found.push(new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)));
    }
  }
  return found;
}

function runsOf({ batch, mesh }: Layer): readonly GeometryGroup[] {
  return Array.isArray(mesh.material) ? mesh.geometry.groups : [{ start: 0, count: batch.indices.length }];
}

function missed(layer: Layer, view: Frustum): number {
  const { positions, indices } = layer.batch;
  const runs: readonly GeometryGroup[] = layer.mesh.intersectsFrustum(view) ? runsOf(layer) : [];
  const corner: Vector3 = new Vector3();
  let left: number = 0;
  for (let at: number = 0; at < indices.length; at += 1) {
    if (!view.containsPoint(corner.fromArray(positions, (indices[at] ?? 0) * 3))) continue;
    if (!runs.some((run: GeometryGroup): boolean => at >= run.start && at < run.start + run.count)) left += 1;
  }
  return left;
}

for (const pinned of PINNED) {
  void test(`${pinned.id} draws the outer ground in view and no longer the whole level`, (): void => {
    const zone: ZoneDef = zoneOf(content, pinned.id);
    const layers: readonly Layer[] = layersOf(zone);
    const views: readonly Frustum[] = frustums(zone);
    assert.equal(layers.reduce((sum: number, layer: Layer): number => sum + layer.batch.indices.length / 3, 0), pinned.whole);
    let draws: number = 0;
    let triangles: number = 0;
    for (const [index, view] of views.entries()) {
      for (const layer of layers) {
        if (layer.mesh.intersectsFrustum(view)) {
          const runs: readonly GeometryGroup[] = runsOf(layer);
          draws += runs.length;
          triangles += runs.reduce((sum: number, run: GeometryGroup): number => sum + run.count / 3, 0);
        }
        if (index % VIEW.checkedView === 0) assert.equal(missed(layer, view), 0, `${layer.name}, view ${index}`);
      }
    }
    assert.ok(triangles / views.length <= pinned.drawn, `${triangles / views.length} triangles`);
    assert.ok(draws / views.length <= pinned.draws, `${draws / views.length} draws`);
  });
}

void test('every triangle of the ground is in one cell, and inside the bounds of that cell', (): void => {
  for (const { name, batch } of layersOf(zoneOf(content, 'ledger_hall_2'))) {
    const { starts, bounds } = must(batch.cells, name);
    assert.equal(starts.at(-1), batch.indices.length, name);
    assert.ok(starts.every((start: number, cell: number): boolean => cell === 0 || start > (starts[cell - 1] ?? 0)), name);
    if (name.includes(' bed ')) continue;
    for (let cell: number = 0; cell < starts.length - 1; cell += 1) {
      const [left, right, low, high, far, near] = bounds.subarray(cell * 6, cell * 6 + 6);
      for (const vertex of batch.indices.subarray(starts[cell], starts[cell + 1])) {
        const [x, y, z] = new Vector3().fromArray(batch.positions, vertex * 3).toArray();
        const across: number = (x - z) * Math.SQRT1_2;
        const along: number = (x + z) * Math.SQRT1_2;
        assert.ok(across >= (left ?? 0) && across <= (right ?? 0) && y >= (low ?? 0) && y <= (high ?? 0) && along >= (far ?? 0) && along <= (near ?? 0), name);
      }
    }
  }
});

void test('the soft edge around the ground keeps the order it was built in, and small ground is left whole', (): void => {
  const { solid, bed } = groundBatches(content, zoneOf(content, 'ledger_hall'));
  const edge: SeenBatch = must([...bed.values()][0], 'edge');
  assert.ok(edge.cells !== null);
  let next: number = 0;
  for (const vertex of edge.indices) {
    assert.ok(vertex <= next);
    next = Math.max(next, vertex + 1);
  }
  assert.equal(next, edge.positions.length / 3);
  for (const batch of [...solid.values(), ...bed.values()]) assert.equal(batch.cells !== null, batch.indices.length >= GROUND_RUNS.least * 3);
});
