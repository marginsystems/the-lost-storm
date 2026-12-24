import type { ReadonlyVec2, Vec2 } from '../sim/math.ts';
import { distance } from '../sim/math.ts';
import type { NavGrid } from '../sim/nav/grid.ts';
import { cellCenter, cellIndex, nearestWalkable } from '../sim/nav/grid.ts';

export const DESCENT_WALK = { snap: 8, stride: 20, shift: 1, patience: 6, pass: 12 } as const;

const SIDES: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function cellOf(grid: NavGrid, point: ReadonlyVec2): number {
  const near: Vec2 | null = nearestWalkable(grid, point, DESCENT_WALK.snap);
  return near === null ? -1 : cellIndex(grid, near.x, near.z);
}

function open(grid: NavGrid, column: number, row: number): boolean {
  return column >= 0 && row >= 0 && column < grid.columns && row < grid.rows && grid.walkable[row * grid.columns + column] === 1;
}

function wayTo(grid: NavGrid, start: number, goal: number): Int32Array | null {
  const toward: Int32Array = new Int32Array(grid.columns * grid.rows).fill(-1);
  toward[goal] = goal;
  const queue: number[] = [goal];
  for (let head: number = 0; head < queue.length; head += 1) {
    const cell: number = queue[head] ?? goal;
    if (cell === start) return toward;
    const column: number = cell % grid.columns;
    const row: number = Math.floor(cell / grid.columns);
    for (const [dc, dr] of SIDES) {
      const next: number = (row + dr) * grid.columns + column + dc;
      if (!open(grid, column + dc, row + dr) || !open(grid, column + dc, row) || !open(grid, column, row + dr) || toward[next] !== -1) continue;
      toward[next] = cell;
      queue.push(next);
    }
  }
  return null;
}

export function nextLeg(grid: NavGrid, from: ReadonlyVec2, to: ReadonlyVec2): Vec2 | null {
  const start: number = cellOf(grid, from);
  const goal: number = cellOf(grid, to);
  if (start < 0 || goal < 0) return null;
  const toward: Int32Array | null = wayTo(grid, start, goal);
  if (toward === null) return null;
  let cell: number = start;
  for (let step: number = 0; step < DESCENT_WALK.stride / grid.cellSize && cell !== goal; step += 1) cell = toward[cell] ?? goal;
  return cell === goal ? { x: to.x, z: to.z } : cellCenter(grid, cell);
}

export interface Standstill {
  readonly at: Vec2;
  since: number;
}

export function freshStandstill(): Standstill {
  return { at: { x: 0, z: 0 }, since: 0 };
}

export function stoodStill(still: Standstill, time: number, pos: ReadonlyVec2, busy: boolean): boolean {
  if (busy || distance(still.at, pos) > DESCENT_WALK.shift) {
    still.at.x = pos.x;
    still.at.z = pos.z;
    still.since = time;
    return false;
  }
  if (time - still.since < DESCENT_WALK.patience) return false;
  still.since = time;
  return true;
}
