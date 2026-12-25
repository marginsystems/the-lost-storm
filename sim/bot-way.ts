import type { ReadonlyVec2, Vec2 } from './math.ts';
import { distance } from './math.ts';
import type { NavGrid } from './nav/grid.ts';
import { findPath } from './nav/path.ts';

export const BOT_WAY = {
  corner: 1.5,
  headway: 8,
} as const;

export interface BotWay {
  readonly corners: Vec2[];
}

export function wholeWay(grid: NavGrid, from: ReadonlyVec2, to: ReadonlyVec2): BotWay {
  return { corners: findPath(grid, from, to, grid.columns * grid.rows) };
}

export function nextCorner(way: BotWay, pos: ReadonlyVec2): Vec2 | null {
  while (way.corners.length > 1 && distance(pos, way.corners[0] ?? pos) <= BOT_WAY.corner) way.corners.shift();
  return way.corners.length > 1 ? (way.corners[0] ?? null) : null;
}

export function wayLeft(way: BotWay, pos: ReadonlyVec2): number {
  let left: number = 0;
  let at: ReadonlyVec2 = pos;
  for (const corner of way.corners) {
    left += distance(at, corner);
    at = corner;
  }
  return left;
}
