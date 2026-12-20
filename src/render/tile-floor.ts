import type { Content, SurfaceDef, ZoneDef } from '../../sim/content/types.ts';
import { floorCells, tileAtCell } from '../../sim/nav/layout.ts';
import type { FloorCell } from '../../sim/nav/layout.ts';
import { floorOf } from '../../sim/world/descent-path.ts';
import type { FloorCorner, FloorStack } from './floor-stack.ts';
import { createFloorStack, floorPatch } from './floor-stack.ts';
import { metalSurface } from './surfaces.ts';

export type ShareAt = (x: number, z: number) => number;

export interface TilePoint {
  readonly x: number;
  readonly z: number;
}

export interface TileCorner {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly shade: number;
}

export interface TileCover {
  readonly solid: string;
  readonly points: readonly TilePoint[];
  readonly corners: readonly TileCorner[];
  readonly fringes: ReadonlyMap<string, ShareAt>;
  readonly outside: ShareAt | null;
}

export function tileFloorStack(content: Content, zone: ZoneDef, outsideShade: number): FloorStack | null {
  if (floorOf(zone) === undefined || zone.outside === null || zone.walls !== null || zone.terrain !== null || zone.drifts.length > 0) return null;
  const surfaces: string[] = [...new Set(floorCells(zone).map((cell: FloorCell): string => zone.floors[tileAtCell(zone, cell.column, cell.row)] ?? ''))].filter((id: string): boolean => id !== '');
  const { surface } = zone.outside;
  if (surfaces.length === 0 || surfaces.includes(surface)) return null;
  const plain: boolean = [...surfaces, surface].every((id: string): boolean => {
    const def: SurfaceDef | undefined = content.surfaces.get(id);
    return def !== undefined && !metalSurface(def);
  });
  return plain ? createFloorStack(surfaces, surfaces, [surface], outsideShade) : null;
}

function shares(points: readonly TilePoint[], shareAt: ShareAt | null | undefined): readonly number[] | null {
  if (shareAt === null || shareAt === undefined) return null;
  const found: number[] = points.map((point: TilePoint): number => shareAt(point.x, point.z));
  return found.every((share: number): boolean => share <= 0) ? null : found;
}

export function coverTile(stack: FloorStack, cover: TileCover): boolean {
  return floorPatch(stack, {
    side: Math.round(Math.sqrt(cover.corners.length)),
    corners: cover.corners.map((corner: TileCorner): FloorCorner => ({ x: corner.x, y: corner.y, z: corner.z, nx: 0, ny: 1, nz: 0 })),
    shades: cover.corners.map((corner: TileCorner): number => corner.shade),
    solid: cover.solid,
    fringes: stack.fringes.map((id: string): readonly number[] | null => shares(cover.points, cover.fringes.get(id))),
    blends: [shares(cover.points, cover.outside)],
  });
}
