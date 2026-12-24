import type { Mesh } from 'three';
import { Frustum, Matrix4, OrthographicCamera, PerspectiveCamera } from 'three';
import { loadContent } from '../sim/content/content.ts';
import type { ZoneDef } from '../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../sim/nav/layout.ts';
import type { IsoCamera } from '../src/render/iso-camera.ts';
import { CAMERA, createIsoCamera } from '../src/render/iso-camera.ts';
import { liftAt } from '../src/render/terrain-lift.ts';

const VIEW = { width: 1920, height: 1080, near: 1, far: 220, everyCell: 4 } as const;
const SUN = { x: -16, y: 24, z: 10, reach: 30, near: 1, far: 90 } as const;

export const CAVE_LEVELS: readonly string[] = ['under_hall', 'under_hall_2', 'under_hall_3'];

export interface ViewCount {
  readonly draws: number;
  readonly triangles: number;
}

export interface CaveViews {
  readonly screen: ViewCount;
  readonly shadow: ViewCount;
}

export function caveLevels(): readonly ZoneDef[] {
  const zones: ReadonlyMap<string, ZoneDef> = loadContent().zones;
  return CAVE_LEVELS.map((id: string): ZoneDef => {
    const zone: ZoneDef | undefined = zones.get(id);
    if (zone === undefined) throw new Error(id);
    return zone;
  });
}

function trianglesOf(mesh: Mesh): number {
  return (mesh.geometry.index?.count ?? 0) / 3;
}

export function caveViews(zone: ZoneDef, meshes: readonly Mesh[], shadowTriangles: (mesh: Mesh) => number = trianglesOf): CaveViews {
  for (const mesh of meshes) mesh.updateMatrixWorld(true);
  const camera: PerspectiveCamera = new PerspectiveCamera(CAMERA.fov, VIEW.width / VIEW.height, VIEW.near, VIEW.far);
  const iso: IsoCamera = createIsoCamera(camera, VIEW, (): boolean => true);
  const sun: OrthographicCamera = new OrthographicCamera(-SUN.reach, SUN.reach, SUN.reach, -SUN.reach, SUN.near, SUN.far);
  const frustum: Frustum = new Frustum();
  const seen = (viewer: PerspectiveCamera | OrthographicCamera, triangles: (mesh: Mesh) => number): ViewCount => {
    viewer.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(viewer.projectionMatrix, viewer.matrixWorldInverse));
    const drawn: readonly Mesh[] = meshes.filter((mesh: Mesh): boolean => triangles(mesh) > 0 && frustum.intersectsObject(mesh));
    return { draws: drawn.length, triangles: drawn.reduce((sum: number, mesh: Mesh): number => sum + triangles(mesh), 0) };
  };
  const screens: ViewCount[] = [];
  const shadows: ViewCount[] = [];
  for (let row: number = 0; row < zoneRows(zone); row += VIEW.everyCell) {
    for (let column: number = 0; column < zoneColumns(zone); column += VIEW.everyCell) {
      if (!isFloorCell(zone, column, row)) continue;
      const x: number = (column + 0.5) * zone.cellSize;
      const z: number = (row + 0.5) * zone.cellSize;
      const y: number = liftAt(zone, x, z);
      iso.snap(x, z, y);
      screens.push(seen(camera, trianglesOf));
      sun.position.set(x + SUN.x, y + SUN.y, z + SUN.z);
      sun.lookAt(x, y, z);
      shadows.push(seen(sun, shadowTriangles));
    }
  }
  const mean = (counts: readonly ViewCount[]): ViewCount => ({
    draws: counts.reduce((sum: number, count: ViewCount): number => sum + count.draws, 0) / counts.length,
    triangles: counts.reduce((sum: number, count: ViewCount): number => sum + count.triangles, 0) / counts.length,
  });
  return { screen: mean(screens), shadow: mean(shadows) };
}
