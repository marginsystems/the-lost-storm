import type { SurfaceDef, ZoneDef } from '../content/types.ts';
import { isFloorTile, tileAtCell } from './layout.ts';

export interface TileFacts {
  readonly columns: number;
  readonly rows: number;
  readonly stride: number;
  readonly floor: Uint8Array;
  readonly blocks: Uint8Array;
  readonly pace: Float32Array;
  readonly anyBlocks: boolean;
}

export function tileFacts(zone: ZoneDef, surfaces: ReadonlyMap<string, SurfaceDef>): TileFacts {
  const columns: number = zone.tiles.reduce((most: number, line: string): number => Math.max(most, line.length), 0);
  const rows: number = zone.tiles.length;
  const stride: number = columns + 2;
  const floor: Uint8Array = new Uint8Array(stride * (rows + 2));
  const blocks: Uint8Array = new Uint8Array(floor.length);
  const pace: Float32Array = new Float32Array(floor.length).fill(1);
  let anyBlocks: boolean = false;
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const tile: string = tileAtCell(zone, column, row);
      if (!isFloorTile(zone, tile)) continue;
      const at: number = (row + 1) * stride + column + 1;
      const surface: SurfaceDef | undefined = surfaces.get(zone.floors[tile] ?? '');
      floor[at] = 1;
      pace[at] = surface?.pace ?? 1;
      if (surface?.blocks !== true) continue;
      blocks[at] = 1;
      anyBlocks = true;
    }
  }
  return { columns, rows, stride, floor, blocks, pace, anyBlocks };
}

export function tileSteps(count: number, step: number, shift: number, tileSize: number, tiles: number): Int32Array {
  const steps: Int32Array = new Int32Array(count);
  for (let at: number = 0; at < count; at += 1) {
    const tile: number = Math.floor(((at + 0.5) * step + shift) / tileSize);
    steps[at] = Math.min(tiles, Math.max(-1, tile)) + 1;
  }
  return steps;
}
