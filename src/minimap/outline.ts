export const OUTLINE = {
  level: 0.5,
  patchCells: 32,
  centreWeight: 2,
  sideWeight: 1,
  whole: 16,
  clearFrom: 0.85,
} as const;

export interface CellRect {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}

export interface OutlineGrid {
  readonly columns: number;
  readonly rows: number;
  readonly cellSize: number;
  solid(column: number, row: number): boolean;
  light(column: number, row: number): number;
}

export interface OutlineLines {
  readonly clear: readonly number[];
  readonly faint: readonly number[];
}

interface Corner {
  readonly x: number;
  readonly z: number;
}

function mass(grid: OutlineGrid, column: number, row: number): number {
  let sum: number = 0;
  for (let dz: number = -1; dz <= 1; dz += 1) {
    for (let dx: number = -1; dx <= 1; dx += 1) {
      if (!grid.solid(column + dx, row + dz)) continue;
      sum += (dx === 0 ? OUTLINE.centreWeight : OUTLINE.sideWeight) * (dz === 0 ? OUTLINE.centreWeight : OUTLINE.sideWeight);
    }
  }
  return sum / OUTLINE.whole;
}

function crossing(from: number, to: number): number {
  return (OUTLINE.level - from) / (to - from);
}

export function outlineOf(grid: OutlineGrid, rect: CellRect): OutlineLines {
  const clear: number[] = [];
  const faint: number[] = [];
  const across: number = rect.columns + 1;
  const field: Float32Array = new Float32Array(across * (rect.rows + 1));
  const lit: Float32Array = new Float32Array(across * (rect.rows + 1));
  for (let row: number = 0; row <= rect.rows; row += 1) {
    for (let column: number = 0; column <= rect.columns; column += 1) {
      const at: number = row * across + column;
      const light: number = grid.light(rect.column + column, rect.row + row);
      lit[at] = light;
      field[at] = light > 0 ? mass(grid, rect.column + column, rect.row + row) : 0;
    }
  }
  for (let row: number = 0; row < rect.rows; row += 1) {
    for (let column: number = 0; column < rect.columns; column += 1) {
      const at: number = row * across + column;
      const light: number = Math.min(lit[at] ?? 0, lit[at + 1] ?? 0, lit[at + across] ?? 0, lit[at + across + 1] ?? 0);
      if (light <= 0) continue;
      const nearLeft: number = field[at] ?? 0;
      const nearRight: number = field[at + 1] ?? 0;
      const farLeft: number = field[at + across] ?? 0;
      const farRight: number = field[at + across + 1] ?? 0;
      const x: number = rect.column + column + 0.5;
      const z: number = rect.row + row + 0.5;
      const ends: Corner[] = [];
      if (nearLeft >= OUTLINE.level !== nearRight >= OUTLINE.level) ends.push({ x: x + crossing(nearLeft, nearRight), z });
      if (nearRight >= OUTLINE.level !== farRight >= OUTLINE.level) ends.push({ x: x + 1, z: z + crossing(nearRight, farRight) });
      if (farLeft >= OUTLINE.level !== farRight >= OUTLINE.level) ends.push({ x: x + crossing(farLeft, farRight), z: z + 1 });
      if (nearLeft >= OUTLINE.level !== farLeft >= OUTLINE.level) ends.push({ x, z: z + crossing(nearLeft, farLeft) });
      const lines: number[] = light < OUTLINE.clearFrom ? faint : clear;
      for (let end: number = 0; end + 1 < ends.length; end += 2) {
        const from: Corner | undefined = ends[end];
        const to: Corner | undefined = ends[end + 1];
        if (from !== undefined && to !== undefined) lines.push(from.x * grid.cellSize, from.z * grid.cellSize, to.x * grid.cellSize, to.z * grid.cellSize);
      }
    }
  }
  return { clear, faint };
}

export function patchesIn(rect: CellRect, columns: number, rows: number): readonly CellRect[] {
  const size: number = OUTLINE.patchCells;
  const left: number = Math.max(0, Math.floor((rect.column - 1) / size));
  const top: number = Math.max(0, Math.floor((rect.row - 1) / size));
  const right: number = Math.min(Math.ceil(columns / size) - 1, Math.floor((rect.column + rect.columns) / size));
  const bottom: number = Math.min(Math.ceil(rows / size) - 1, Math.floor((rect.row + rect.rows) / size));
  const patches: CellRect[] = [];
  for (let row: number = top; row <= bottom; row += 1) {
    for (let column: number = left; column <= right; column += 1) {
      patches.push({ column: column * size, row: row * size, columns: Math.min(size, columns - column * size), rows: Math.min(size, rows - row * size) });
    }
  }
  return patches;
}
