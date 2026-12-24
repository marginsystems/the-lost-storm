import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import { BoxGeometry, DirectionalLight, Frustum, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 as Point } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { zoneOf } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';
import { propCell } from './prop-cells.ts';
import { STAGE } from './stage.ts';
import type { StillCells } from './still-cells.ts';
import { drawSeenCells, stillCellsIn } from './still-cells.ts';
import { liftAt, useTerrain } from './terrain-lift.ts';
import type { StaticPlacement } from './zone-placements.ts';
import { appearance, staticPlacements } from './zone-placements.ts';

interface Pinned {
  readonly id: string;
  readonly batches: number;
  readonly asked: number;
}

const VIEW = { width: 1920, height: 1080, near: 1, far: 220, everyCell: 4, within: 0.6 } as const;

const PINNED: readonly Pinned[] = [
  { id: 'lava_depths', batches: 1361, asked: 105.7 },
  { id: 'lava_depths_2', batches: 1320, asked: 120.7 },
  { id: 'lava_depths_3', batches: 1239, asked: 112.6 },
  { id: 'ledger_hall', batches: 183, asked: 34.4 },
  { id: 'ledger_hall_2', batches: 196, asked: 26.1 },
  { id: 'ledger_hall_3', batches: 161, asked: 22.4 },
];

const content: Content = loadContent();
const NO_PROPS: ReadonlyMap<string, PropDef> = new Map<string, PropDef>();
const BOX: BoxGeometry = new BoxGeometry();
const PLAIN: MeshBasicMaterial = new MeshBasicMaterial();

function hold(still: StillCells, zone: ZoneDef): InstancedMesh[] {
  useTerrain(zone, content.props);
  const batches: Map<string, Vector3[]> = new Map<string, Vector3[]>();
  const place = (prop: string, x: number, z: number, size: number, casts: boolean): void => {
    const def: PropDef | undefined = content.props.get(prop);
    if (def === undefined) return;
    const key: string = `${prop}:${appearance(def.model, def.scale * size, x, z).model}:${String(casts && def.shadow)}:${propCell(x, z)}`;
    const batch: Vector3[] = batches.get(key) ?? [];
    const foot: number = liftAt(zone, x, z);
    batch.push(new Point(x, foot, z), new Point(x, foot + def.height * size, z));
    batches.set(key, batch);
  };
  staticPlacements(content, zone, QUALITY_TIERS.desktop.barrierRows).forEach(({ prop, x, z, size, castShadow }: StaticPlacement): void => place(prop, x, z, size, castShadow));
  zone.props.filter(({ prop, when }: ZoneProp): boolean => when.length === 0 && (content.props.get(prop)?.cache ?? null) === null).forEach(({ prop, x, z }: ZoneProp): void => place(prop, x, z, 1, true));
  return [...batches.values()].map((points: readonly Vector3[]): InstancedMesh => {
    const mesh: InstancedMesh = new InstancedMesh(BOX, PLAIN, points.length);
    points.forEach(({ x, y, z }: Vector3, index: number): void => void mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, y, z)));
    mesh.computeBoundingSphere();
    still.hold(mesh);
    return mesh;
  });
}

function asked(zone: ZoneDef): Omit<Pinned, 'id'> {
  const still: StillCells = stillCellsIn(new Group());
  const batches: readonly InstancedMesh[] = hold(still, zone);
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = true;
  Object.assign(storm.shadow.camera, { left: -STAGE.shadowExtent, right: STAGE.shadowExtent, top: STAGE.shadowExtent, bottom: -STAGE.shadowExtent, near: 1, far: STAGE.shadowFar }).updateProjectionMatrix();
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, VIEW.width / VIEW.height, VIEW.near, VIEW.far);
  const iso: IsoCamera = createIsoCamera(camera, VIEW, (): boolean => true);
  let places: number = 0;
  let open: number = 0;
  for (let row: number = 0; row < zoneRows(zone); row += VIEW.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += VIEW.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      const y: number = liftAt(zone, x, z);
      iso.snap(x, z, y);
      storm.target.position.set(x, y, z);
      storm.position.set(x + STAGE.stormOffsetX, y + STAGE.stormOffsetY, z + STAGE.stormOffsetZ);
      places += 1;
      drawSeenCells(camera, storm, (): void => {
        const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const mesh of batches) {
          const inCell: boolean = mesh.parent?.visible === true;
          if (inCell) open += 1;
          assert.ok(inCell || !mesh.intersectsFrustum(view));
        }
      });
    }
  }
  still.dispose();
  return { batches: batches.length, asked: open / places };
}

for (const pinned of PINNED) {
  void test(`${pinned.id} asks only the batches near the view`, (context: TestContext): void => {
    const zone: ZoneDef = zoneOf(content, pinned.id);
    context.after((): void => useTerrain({ ...zone, terrain: null }, NO_PROPS));
    const found: Omit<Pinned, 'id'> = asked(zone);
    assert.equal(found.batches, pinned.batches);
    assert.ok(Math.abs(found.asked - pinned.asked) < VIEW.within, `${found.asked} asked`);
  });
}
