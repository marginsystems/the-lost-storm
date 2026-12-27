import type { Vec2 } from '../math.ts';

export const CROWD_GRID = {
  offset: 2 ** 20,
  slack: 1.001,
} as const;

export interface CrowdGrid {
  readonly size: number;
  readonly columns: Map<number, Map<number, number[]>>;
  readonly columnOf: number[];
  readonly rowOf: number[];
}

function cellOf(size: number, at: number): number {
  return Math.floor(at / size) + CROWD_GRID.offset;
}

function place(grid: CrowdGrid, index: number, column: number, row: number): void {
  let rows: Map<number, number[]> | undefined = grid.columns.get(column);
  if (rows === undefined) {
    rows = new Map<number, number[]>();
    grid.columns.set(column, rows);
  }
  const cell: number[] | undefined = rows.get(row);
  if (cell === undefined) rows.set(row, [index]);
  else cell.push(index);
}

export function crowdGrid(positions: readonly Vec2[], reach: number): CrowdGrid {
  const size: number = reach * CROWD_GRID.slack;
  const grid: CrowdGrid = { size, columns: new Map<number, Map<number, number[]>>(), columnOf: [], rowOf: [] };
  positions.forEach((pos: Vec2, index: number): void => {
    const column: number = cellOf(size, pos.x);
    const row: number = cellOf(size, pos.z);
    grid.columnOf.push(column);
    grid.rowOf.push(row);
    place(grid, index, column, row);
  });
  return grid;
}

export function addToGrid(grid: CrowdGrid, index: number, pos: Vec2): void {
  const column: number = cellOf(grid.size, pos.x);
  const row: number = cellOf(grid.size, pos.z);
  grid.columnOf[index] = column;
  grid.rowOf[index] = row;
  place(grid, index, column, row);
}

export function moveInGrid(grid: CrowdGrid, index: number, pos: Vec2): boolean {
  const wasColumn: number | undefined = grid.columnOf[index];
  const wasRow: number | undefined = grid.rowOf[index];
  const column: number = cellOf(grid.size, pos.x);
  const row: number = cellOf(grid.size, pos.z);
  if (wasColumn === undefined || wasRow === undefined || (wasColumn === column && wasRow === row)) return false;
  const cell: number[] | undefined = grid.columns.get(wasColumn)?.get(wasRow);
  if (cell !== undefined) {
    const at: number = cell.indexOf(index);
    if (at >= 0) {
      const last: number | undefined = cell.pop();
      if (last !== undefined && at < cell.length) cell[at] = last;
    }
  }
  grid.columnOf[index] = column;
  grid.rowOf[index] = row;
  place(grid, index, column, row);
  return true;
}

let scratch: Int32Array = new Int32Array(256);

function growScratch(needed: number): void {
  let next: number = scratch.length;
  while (next < needed) next *= 2;
  const resized: Int32Array = new Int32Array(next);
  resized.set(scratch);
  scratch = resized;
}

export function neighboursAfterView(grid: CrowdGrid, pos: Vec2, after: number): Int32Array {
  const cx: number = cellOf(grid.size, pos.x);
  const cz: number = cellOf(grid.size, pos.z);
  let count: number = 0;
  for (let dx: number = -1; dx <= 1; dx += 1) {
    const rows: Map<number, number[]> | undefined = grid.columns.get(cx + dx);
    if (rows === undefined) continue;
    for (let dz: number = -1; dz <= 1; dz += 1) {
      const cell: number[] | undefined = rows.get(cz + dz);
      if (cell === undefined) continue;
      for (let i: number = 0; i < cell.length; i += 1) {
        const index: number | undefined = cell[i];
        if (index === undefined || index <= after) continue;
        if (count >= scratch.length) growScratch(count + 1);
        scratch[count] = index;
        count += 1;
      }
    }
  }
  const view: Int32Array = scratch.subarray(0, count);
  if (count > 1) view.sort();
  return view;
}

export function neighboursAfter(grid: CrowdGrid, pos: Vec2, after: number): number[] {
  const view: Int32Array = neighboursAfterView(grid, pos, after);
  return Array.from(view);
}
