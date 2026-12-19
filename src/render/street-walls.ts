import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, wallEdges, type WallEdge, type WallSide } from '../../sim/nav/layout.ts';
import type { Horizon } from './horizons.ts';

import { shoreKit, STONE_ONLY, type BoundaryKit } from './shore-kits.ts';

const WALL = { span: 3, setback: 0.44, near: 0.68, low: 0.92, variation: 0.12 } as const;

export interface ShorePiece extends Horizon {
  readonly rise: number;
}

const OUT: Readonly<Record<WallSide, readonly [number, number]>> = {
  north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0],
};

export function streetWalls(zone: ZoneDef, stoneOnly: boolean = STONE_ONLY): ShorePiece[] {
  const kit: BoundaryKit | undefined = shoreKit(zone);
  if (kit === undefined || stoneOnly) return [];
  const scale: number = zone.cellSize / WALL.span;
  const inset: number = WALL.setback * scale;
  const result: ShorePiece[] = [];
  for (const edge of wallEdges(zone)) {
    const [dx, dz] = OUT[edge.side];
    const seed: number = pattern(edge);
    const model: string = kit.courses[seed % kit.courses.length] ?? kit.courses[0];
    const rise: number = (edge.tall ? 1 : WALL.near) * (WALL.low + WALL.variation * ((seed >>> 8) % 101) / 100);
    const yaw: number = Math.atan2(-dx, -dz);
    const x: number = edge.x + dx * inset;
    const z: number = edge.z + dz * inset;
    result.push({ x, z, yaw, model, y: 0, surfaces: kit.surfaces, scale, rise, foreground: true });
    if (dz === 0) continue;
    for (const step of [-1, 1]) {
      const column: number = edge.column + step;
      if (isFloorCell(zone, column, edge.row) || isFloorCell(zone, column, edge.row + dz)) continue;
      result.push({ x: x + step * (zone.cellSize / 2 + inset), z, yaw, model: kit.pier, y: 0, surfaces: kit.surfaces, scale, rise, foreground: true });
    }
  }
  return result;
}

function pattern(edge: WallEdge): number {
  const seed: number = Math.imul(edge.column + 1, 73856093) ^ Math.imul(edge.row + 1, 19349663);
  return (seed ^ (seed >>> 13)) >>> 0;
}
