import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Uint32BufferAttribute } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import type { Work } from '../../sim/work.ts';
import { tileLift } from './terrain-lift.ts';

interface CaveLidTuning {
  readonly reach: number;
  readonly drop: number;
}

export const CAVE_LID: CaveLidTuning = { reach: 17, drop: 3.6 };

export interface LidShape {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
}

interface LidGrid {
  readonly columns: number;
  readonly rows: number;
  readonly heights: Float32Array;
}

const OPEN: number = Number.POSITIVE_INFINITY;
const AROUND: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export const NO_LID: LidShape = { positions: [], indices: [] };

function* lidHeights(zone: ZoneDef): Work<LidGrid> {
  const columns: number = zoneColumns(zone) + CAVE_LID.reach * 2;
  const rows: number = zoneRows(zone) + CAVE_LID.reach * 2;
  const heights: Float32Array = new Float32Array(columns * rows).fill(OPEN);
  let edge: number[] = [];
  for (let row: number = 0; row < zoneRows(zone); row += 1) {
    yield;
    for (let column: number = 0; column < zoneColumns(zone); column += 1) {
      if (!isFloorCell(zone, column, row)) continue;
      const at: number = (row + CAVE_LID.reach) * columns + column + CAVE_LID.reach;
      heights[at] = tileLift(zone, column, row, (column + 0.5) * zone.cellSize, (row + 0.5) * zone.cellSize) - CAVE_LID.drop;
      edge.push(at);
    }
  }
  for (let ring: number = 0; ring < CAVE_LID.reach; ring += 1) {
    yield;
    const found: Map<number, number> = new Map<number, number>();
    for (const at of edge) {
      const column: number = at % columns;
      const row: number = Math.floor(at / columns);
      for (const [dx, dz] of AROUND) {
        const next: number = (row + dz) * columns + column + dx;
        if (column + dx < 0 || column + dx >= columns || row + dz < 0 || row + dz >= rows || (heights[next] ?? 0) !== OPEN) continue;
        found.set(next, Math.min(found.get(next) ?? OPEN, heights[at] ?? OPEN));
      }
    }
    for (const [at, height] of found) heights[at] = height;
    edge = [...found.keys()];
  }
  return { columns, rows, heights };
}

export function* caveLidShape(zone: ZoneDef): Work<LidShape> {
  const { columns, rows, heights } = yield* lidHeights(zone);
  const positions: number[] = [];
  const indices: number[] = [];
  const heightAt = (column: number, row: number): number => (column < 0 || row < 0 || column >= columns || row >= rows ? OPEN : heights[row * columns + column] ?? OPEN);
  const cornerAt = (column: number, row: number): number => Math.min(heightAt(column - 1, row - 1), heightAt(column, row - 1), heightAt(column - 1, row), heightAt(column, row));
  const covered = (column: number, row: number): boolean => heightAt(column, row) !== OPEN && !isFloorCell(zone, column - CAVE_LID.reach, row - CAVE_LID.reach);
  const place = (column: number, row: number): number => {
    positions.push((column - CAVE_LID.reach) * zone.cellSize, cornerAt(column, row), (row - CAVE_LID.reach) * zone.cellSize);
    return positions.length / 3 - 1;
  };
  for (let row: number = 0; row < rows; row += 1) {
    yield;
    for (let column: number = 0; column < columns; column += 1) {
      if (!covered(column, row)) continue;
      const level: number = cornerAt(column, row);
      let end: number = column + 1;
      const flat = (at: number): boolean => cornerAt(at, row) === level && cornerAt(at, row + 1) === level;
      if (flat(column) && flat(end)) while (covered(end, row) && flat(end + 1)) end += 1;
      const first: number = place(column, row);
      place(column, row + 1);
      place(end, row + 1);
      place(end, row);
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      column = end - 1;
    }
  }
  return { positions, indices };
}

export function caveDark(): MeshBasicMaterial {
  return new MeshBasicMaterial({ name: 'cave-lid', color: 0x000000, fog: false });
}

export function caveLid(shape: LidShape): Mesh<BufferGeometry, MeshBasicMaterial> {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(shape.positions, 3));
  geometry.setIndex(new Uint32BufferAttribute(shape.indices, 1));
  geometry.computeBoundingSphere();
  const lid: Mesh<BufferGeometry, MeshBasicMaterial> = new Mesh(geometry, caveDark());
  lid.matrixAutoUpdate = false;
  return lid;
}
