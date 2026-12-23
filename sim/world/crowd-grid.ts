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

export function moveInGrid(grid: CrowdGrid, index: number, pos: Vec2): boolean {
  const wasColumn: number | undefined = grid.columnOf[index];
  const wasRow: number | undefined = grid.rowOf[index];
  const column: number = cellOf(grid.size, pos.x);
  const row: number = cellOf(grid.size, pos.z);
  if (wasColumn === undefined || wasRow === undefined || (wasColumn === column && wasRow === row)) return false;
  const cell: number[] | undefined = grid.columns.get(wasColumn)?.get(wasRow);
  if (cell !== undefined) {
    const at: number = cell.indexOf(index);
    if (at >= 0) cell.splice(at, 1);
  }
  grid.columnOf[index] = column;
  grid.rowOf[index] = row;
  place(grid, index, column, row);
  return true;
}

export function neighboursAfter(grid: CrowdGrid, pos: Vec2, after: number): number[] {
  const cx: number = cellOf(grid.size, pos.x);
  const cz: number = cellOf(grid.size, pos.z);
  const found: number[] = [];
  for (let dx: number = -1; dx <= 1; dx += 1) {
    const rows: Map<number, number[]> | undefined = grid.columns.get(cx + dx);
    if (rows === undefined) continue;
    for (let dz: number = -1; dz <= 1; dz += 1) {
      const cell: number[] | undefined = rows.get(cz + dz);
      if (cell === undefined) continue;
      for (const index of cell) if (index > after) found.push(index);
    }
  }
  return found.length > 1 ? found.toSorted((a: number, b: number): number => a - b) : found;
}
