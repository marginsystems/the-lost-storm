import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { test } from 'node:test';
import type { Frustum } from 'three';
import { DirectionalLight, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { zoneOf } from '../../test/support.ts';
import { QUALITY_TIERS } from '../mobile/quality.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import { CAMERA, createIsoCamera } from '../render/iso-camera.ts';
import { propCell } from '../render/prop-cells.ts';
import { STAGE } from '../render/stage.ts';
import { liftAt, useTerrain } from '../render/terrain-lift.ts';
import type { StaticPlacement } from '../render/zone-placements.ts';
import { staticPlacements } from '../render/zone-placements.ts';
import type { SeenShadows } from './seen-shadows.ts';
import { seenShadows } from './seen-shadows.ts';

interface Pinned {
  readonly id: string;
  readonly inMap: number;
  readonly seen: number;
}

const NEAR: number = 0.06;
const VIEW = { width: 1920, height: 1080, near: 1, far: 220, everyCell: 4 } as const;

const PINNED: readonly Pinned[] = [
  { id: 'lava_depths', inMap: 49.5, seen: 27.2 },
  { id: 'lava_depths_2', inMap: 52, seen: 26.8 },
  { id: 'lava_depths_3', inMap: 47.5, seen: 26.2 },
  { id: 'ledger_hall', inMap: 17.4, seen: 9.4 },
  { id: 'ledger_hall_2', inMap: 9.6, seen: 4.6 },
  { id: 'ledger_hall_3', inMap: 9.2, seen: 4.6 },
];

const content: Content = loadContent();
const NO_PROPS: ReadonlyMap<string, PropDef> = new Map<string, PropDef>();

function casters(zone: ZoneDef): readonly Sphere[] {
  useTerrain(zone, content.props);
  const points: Map<string, Vector3[]> = new Map<string, Vector3[]>();
  const placed: readonly StaticPlacement[] = [...staticPlacements(content, zone, QUALITY_TIERS.desktop.barrierRows), ...zone.props.map(({ prop, x, z }): StaticPlacement => ({ prop, x, z, yaw: 0, size: 1, castShadow: true }))];
  for (const { prop, x, z, size, castShadow } of placed) {
    const def: PropDef | undefined = content.props.get(prop);
    if (def === undefined || !castShadow || !def.shadow) continue;
    const key: string = `${prop}:${propCell(x, z)}`;
    const batch: Vector3[] = points.get(key) ?? [];
    const foot: number = liftAt(zone, x, z);
    batch.push(new Vector3(x, foot, z), new Vector3(x, foot + def.height * size, z));
    points.set(key, batch);
  }
  return [...points.values()].map((batch: Vector3[]): Sphere => new Sphere().setFromPoints(batch));
}

function counted(zone: ZoneDef): Omit<Pinned, 'id'> {
  const storm: DirectionalLight = new DirectionalLight();
  Object.assign(storm.shadow.camera, { left: -STAGE.shadowExtent, right: STAGE.shadowExtent, top: STAGE.shadowExtent, bottom: -STAGE.shadowExtent, near: 1, far: STAGE.shadowFar }).updateProjectionMatrix();
  const seen: SeenShadows = seenShadows(storm);
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, VIEW.width / VIEW.height, VIEW.near, VIEW.far);
  const iso: IsoCamera = createIsoCamera(camera, VIEW, (): boolean => true);
  const spheres: readonly Sphere[] = casters(zone);
  const drawn = (frustum: Frustum): number => spheres.filter((sphere: Sphere): boolean => frustum.intersectsSphere(sphere)).length;
  let places: number = 0;
  let inMap: number = 0;
  let inView: number = 0;
  for (let row: number = 0; row < zoneRows(zone); row += VIEW.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += VIEW.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      const y: number = liftAt(zone, x, z);
      iso.snap(x, z, y);
      camera.updateMatrixWorld();
      storm.target.position.set(x, y, z);
      storm.position.set(x + STAGE.stormOffsetX, y + STAGE.stormOffsetY, z + STAGE.stormOffsetZ);
      storm.updateMatrixWorld();
      storm.target.updateMatrixWorld();
      storm.shadow.updateMatrices(storm);
      places += 1;
      inMap += drawn(storm.shadow.getFrustum());
      seen.during(camera, (): void => {
        inView += drawn(storm.shadow.getFrustum());
      });
    }
  }
  return { inMap: inMap / places, seen: inView / places };
}

for (const pinned of PINNED) {
  void test(`${pinned.id} draws about half of the casters around the hero into the shadow map`, (context: TestContext): void => {
    const zone: ZoneDef = zoneOf(content, pinned.id);
    context.after((): void => useTerrain({ ...zone, terrain: null }, NO_PROPS));
    const { inMap, seen }: Omit<Pinned, 'id'> = counted(zone);
    assert.ok(Math.abs(inMap - pinned.inMap) < NEAR, `${inMap} in the map`);
    assert.ok(Math.abs(seen - pinned.seen) < NEAR, `${seen} seen`);
  });
}
