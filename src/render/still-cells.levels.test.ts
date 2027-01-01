import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { test } from 'node:test';
import type { Object3D, Vector3 } from 'three';
import { BoxGeometry, DirectionalLight, Frustum, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 as Point } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, ZoneDef, ZoneProp } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { zoneOf } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import type { IsoCamera } from './iso-camera.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';
import { propCell } from './prop-cells.ts';
import type { StillCells } from './still-cells.ts';
import { drawSeenCells, stillCellsIn } from './still-cells.ts';
import { liftAt, useTerrain } from './terrain-lift.ts';
import type { StaticPlacement } from './zone-placements.ts';
import { appearance, staticPlacements } from './zone-placements.ts';

interface Drawn {
  readonly batches: number;
  readonly looks: number;
  readonly apart: number;
  readonly joined: number;
}

interface Pinned extends Drawn {
  readonly id: string;
}

const VIEW = { width: 1920, height: 1080, near: 1, far: 220, everyCell: 4, within: 0.6 } as const;

const PINNED: readonly Pinned[] = [
  { id: 'lava_depths', batches: 1361, looks: 55, apart: 34.4, joined: 19.0 },
  { id: 'lava_depths_2', batches: 1320, looks: 55, apart: 41.9, joined: 21.1 },
  { id: 'lava_depths_3', batches: 1239, looks: 54, apart: 37.6, joined: 20.3 },
  { id: 'ledger_hall', batches: 183, looks: 18, apart: 15.2, joined: 4.8 },
  { id: 'ledger_hall_2', batches: 196, looks: 15, apart: 11.3, joined: 3.7 },
  { id: 'ledger_hall_3', batches: 161, looks: 13, apart: 9.0, joined: 3.3 },
];

const content: Content = loadContent();
const NO_PROPS: ReadonlyMap<string, PropDef> = new Map<string, PropDef>();
const PLAIN: MeshBasicMaterial = new MeshBasicMaterial();

interface Batch {
  readonly look: string;
  readonly casts: boolean;
  readonly points: Vector3[];
}

function hold(still: StillCells, zone: ZoneDef): InstancedMesh[] {
  useTerrain(zone, content.props);
  const shapes: Map<string, BoxGeometry> = new Map<string, BoxGeometry>();
  const batches: Map<string, Batch> = new Map<string, Batch>();
  const place = (prop: string, x: number, z: number, size: number, casts: boolean): void => {
    const def: PropDef | undefined = content.props.get(prop);
    if (def === undefined) return;
    const look: string = `${prop}:${appearance(def.model, def.scale * size, x, z).model}`;
    const key: string = `${look}:${String(casts && def.shadow)}:${propCell(x, z)}`;
    const batch: Batch = batches.get(key) ?? { look, casts: casts && def.shadow, points: [] };
    const foot: number = liftAt(zone, x, z);
    batch.points.push(new Point(x, foot, z), new Point(x, foot + def.height * size, z));
    batches.set(key, batch);
  };
  staticPlacements(content, zone, QUALITY_TIERS.desktop.barrierRows).forEach(({ prop, x, z, size, castShadow }: StaticPlacement): void => place(prop, x, z, size, castShadow));
  zone.props.filter(({ prop, when }: ZoneProp): boolean => when.length === 0 && (content.props.get(prop)?.cache ?? null) === null).forEach(({ prop, x, z }: ZoneProp): void => place(prop, x, z, 1, true));
  return [...batches.values()].map(({ look, casts, points }: Batch): InstancedMesh => {
    const shape: BoxGeometry = shapes.get(look) ?? new BoxGeometry();
    shapes.set(look, shape);
    const mesh: InstancedMesh = new InstancedMesh(shape, PLAIN, points.length);
    mesh.castShadow = casts;
    points.forEach(({ x, y, z }: Vector3, index: number): void => void mesh.setMatrixAt(index, new Matrix4().makeTranslation(x, y, z)));
    mesh.computeBoundingSphere();
    still.hold(mesh);
    return mesh;
  });
}

function drawn(zone: ZoneDef): Drawn {
  const scene: Scene = new Scene();
  const level: Group = new Group();
  scene.add(level);
  const still: StillCells = stillCellsIn(level);
  const batches: readonly InstancedMesh[] = hold(still, zone);
  const looks: readonly Object3D[] = [...still.children];
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = false;
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, VIEW.width / VIEW.height, VIEW.near, VIEW.far);
  const iso: IsoCamera = createIsoCamera(camera, VIEW, (): boolean => true);
  const sum: { places: number; apart: number; joined: number } = { places: 0, apart: 0, joined: 0 };
  for (let row: number = 0; row < zoneRows(zone); row += VIEW.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += VIEW.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      iso.snap(x, z, liftAt(zone, x, z));
      drawSeenCells(camera, storm, (): void => {
        const view: Frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        sum.places += 1;
        sum.apart += batches.filter((mesh: InstancedMesh): boolean => mesh.intersectsFrustum(view)).length;
        sum.joined += looks.filter((look: Object3D): boolean => look.visible).length;
      });
    }
  }
  still.dispose();
  return { batches: batches.length, looks: looks.length, apart: sum.apart / sum.places, joined: sum.joined / sum.places };
}

for (const pinned of PINNED) {
  void test(`${pinned.id} draws each look in view once`, (context: TestContext): void => {
    const zone: ZoneDef = zoneOf(content, pinned.id);
    context.after((): void => useTerrain({ ...zone, terrain: null }, NO_PROPS));
    const found: Drawn = drawn(zone);
    assert.deepEqual([found.batches, found.looks], [pinned.batches, pinned.looks]);
    assert.ok(Math.abs(found.apart - pinned.apart) < VIEW.within && Math.abs(found.joined - pinned.joined) < VIEW.within, `${found.apart} apart, ${found.joined} joined`);
  });
}
