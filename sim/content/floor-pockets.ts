export const FLOOR_POCKETS = {
  leastCells: 9,
  leastBlock: 2,
} as const;

export interface FloorShape {
  readonly tiles: readonly string[];
  readonly floors: Readonly<Record<string, unknown>>;
  readonly walls: unknown;
  readonly terrain: unknown;
}

export interface PocketCell {
  readonly column: number;
  readonly row: number;
}

export type PocketFault = 'small' | 'thin';

export interface FloorPocket {
  readonly fault: PocketFault;
  readonly cells: readonly PocketCell[];
}

interface Grid {
  readonly columns: number;
  readonly rows: number;
  open(column: number, row: number): boolean;
}

function gridOf(shape: FloorShape): Grid {
  const columns: number = Math.max(0, ...shape.tiles.map((line: string): number => line.length));
  const rows: number = shape.tiles.length;
  return {
    columns,
    rows,
    open(column: number, row: number): boolean {
      const tile: string = shape.tiles[row]?.charAt(column) ?? '';
      return tile === '' || shape.floors[tile] === undefined;
    },
  };
}

function regionFrom(grid: Grid, seen: Uint8Array, column: number, row: number): { readonly cells: PocketCell[]; readonly border: boolean } {
  const cells: PocketCell[] = [];
  const stack: PocketCell[] = [{ column, row }];
  let border: boolean = false;
  seen[row * grid.columns + column] = 1;
  for (let next: PocketCell | undefined = stack.pop(); next !== undefined; next = stack.pop()) {
    cells.push(next);
    if (next.column === 0 || next.row === 0 || next.column === grid.columns - 1 || next.row === grid.rows - 1) border = true;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const c: number = next.column + dc;
      const r: number = next.row + dr;
      if (c < 0 || r < 0 || c >= grid.columns || r >= grid.rows) continue;
      const index: number = r * grid.columns + c;
      if (seen[index] === 1 || !grid.open(c, r)) continue;
      seen[index] = 1;
      stack.push({ column: c, row: r });
    }
  }
  return { cells, border };
}

function holdsBlock(cells: readonly PocketCell[], size: number): boolean {
  const inside: Set<string> = new Set<string>(cells.map((cell: PocketCell): string => `${cell.column},${cell.row}`));
  return cells.some((cell: PocketCell): boolean => {
    for (let dr: number = 0; dr < size; dr += 1) {
      for (let dc: number = 0; dc < size; dc += 1) {
        if (!inside.has(`${cell.column + dc},${cell.row + dr}`)) return false;
      }
    }
    return true;
  });
}

export function floorPockets(shape: FloorShape): FloorPocket[] {
  if (shape.walls !== null || shape.terrain !== null) return [];
  const grid: Grid = gridOf(shape);
  const seen: Uint8Array = new Uint8Array(grid.columns * grid.rows);
  const pockets: FloorPocket[] = [];
  for (let row: number = 0; row < grid.rows; row += 1) {
    for (let column: number = 0; column < grid.columns; column += 1) {
      if (seen[row * grid.columns + column] === 1 || !grid.open(column, row)) continue;
      const region = regionFrom(grid, seen, column, row);
      if (region.border) continue;
      if (region.cells.length < FLOOR_POCKETS.leastCells) pockets.push({ fault: 'small', cells: region.cells });
      else if (!holdsBlock(region.cells, FLOOR_POCKETS.leastBlock)) pockets.push({ fault: 'thin', cells: region.cells });
    }
  }
  return pockets;
}
