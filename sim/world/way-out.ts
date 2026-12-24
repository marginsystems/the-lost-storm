import type { ReadonlyVec2, Vec2 } from '../math.ts';
import type { NavGrid } from '../nav/grid.ts';
import { isWalkable, lineWalkable } from '../nav/grid.ts';

const WAY_OUT = {
  clearance: 1,
  bearings: 72,
  shorter: 0.8,
} as const;

function gapOf(from: ReadonlyVec2, to: ReadonlyVec2): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

export function wayOut(grid: NavGrid, centre: ReadonlyVec2, radius: number, from: ReadonlyVec2): Vec2 | null {
  const reach: number = radius + WAY_OUT.clearance;
  const outward: number = Math.atan2(from.z - centre.z, from.x - centre.x);
  for (let turn: number = 0; turn <= WAY_OUT.bearings; turn += 1) {
    const side: number = turn % 2 === 0 ? 1 : -1;
    const bearing: number = outward + (side * Math.ceil(turn / 2) * Math.PI * 2) / WAY_OUT.bearings;
    const spot: Vec2 = { x: centre.x + Math.cos(bearing) * reach, z: centre.z + Math.sin(bearing) * reach };
    if (isWalkable(grid, spot.x, spot.z) && lineWalkable(grid, from, spot)) return spot;
  }
  return null;
}

export function longestWayOut(radius: number): number {
  return radius * 2 + WAY_OUT.clearance;
}

export function steadyWayOut(grid: NavGrid, centre: ReadonlyVec2, radius: number, from: ReadonlyVec2, kept: Vec2 | null): Vec2 | null {
  const next: Vec2 | null = wayOut(grid, centre, radius, from);
  if (kept === null || gapOf(centre, kept) <= radius || !lineWalkable(grid, from, kept)) return next;
  return next === null || gapOf(from, next) > gapOf(from, kept) - WAY_OUT.shorter ? kept : next;
}
