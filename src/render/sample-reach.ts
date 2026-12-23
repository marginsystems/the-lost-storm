import type { Work } from '../../sim/work.ts';

export interface SampleGrid {
  readonly columns: number;
  readonly rows: number;
  readonly step: number;
}

export type SampleTest = (at: number) => boolean;

export interface NearestSample {
  readonly reach: Float32Array;
  readonly source: Int32Array;
}

export function* nearestSampleWork(grid: SampleGrid, cap: number, seeded: SampleTest): Work<NearestSample> {
  const { columns, rows, step } = grid;
  const diagonal: number = step * Math.SQRT2;
  const reach: Float32Array = new Float32Array(columns * rows).fill(cap);
  const source: Int32Array = new Int32Array(columns * rows).fill(-1);
  for (let at: number = 0; at < reach.length; at += 1) {
    if (!seeded(at)) continue;
    reach[at] = 0;
    source[at] = at;
  }
  const relax = (at: number, from: number, cost: number): void => {
    const through: number = (reach[from] ?? cap) + cost;
    if (through >= (reach[at] ?? cap)) return;
    reach[at] = through;
    source[at] = source[from] ?? -1;
  };
  yield;
  for (let row: number = 0; row < rows; row += 1) {
    yield;
    for (let column: number = 0; column < columns; column += 1) {
      const at: number = row * columns + column;
      if (column > 0) relax(at, at - 1, step);
      if (row > 0) {
        relax(at, at - columns, step);
        if (column > 0) relax(at, at - columns - 1, diagonal);
        if (column < columns - 1) relax(at, at - columns + 1, diagonal);
      }
    }
  }
  for (let row: number = rows - 1; row >= 0; row -= 1) {
    yield;
    for (let column: number = columns - 1; column >= 0; column -= 1) {
      const at: number = row * columns + column;
      if (column < columns - 1) relax(at, at + 1, step);
      if (row < rows - 1) {
        relax(at, at + columns, step);
        if (column < columns - 1) relax(at, at + columns + 1, diagonal);
        if (column > 0) relax(at, at + columns - 1, diagonal);
      }
    }
  }
  return { reach, source };
}
