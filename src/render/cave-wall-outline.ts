import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { tileLift } from './terrain-lift.ts';
import type { Work } from '../../sim/work.ts';

export interface OutlinePoint {
  readonly x: number;
  readonly z: number;
  readonly outX: number;
  readonly outZ: number;
  readonly foot: number;
  readonly along: number;
}

interface Corner {
  readonly x: number;
  readonly z: number;
  readonly foot: number;
}

interface Edge {
  readonly from: string;
  readonly to: string;
  readonly start: Corner;
  used: boolean;
}

interface CaveOutlineTuning {
  readonly step: number;
  readonly smoothing: number;
  readonly passes: number;
  readonly leastLength: number;
}

export const CAVE_OUTLINE: CaveOutlineTuning = {
  step: 0.5,
  smoothing: 4,
  passes: 3,
  leastLength: 6,
};

function* edgesOf(zone: ZoneDef): Work<Map<string, Edge[]>> {
  const size: number = zone.cellSize;
  const edges: Map<string, Edge[]> = new Map<string, Edge[]>();
  const add = (column: number, row: number, ax: number, az: number, bx: number, bz: number): void => {
    const from: string = `${ax},${az}`;
    const start: Corner = { x: ax * size, z: az * size, foot: tileLift(zone, column, row, ax * size, az * size) };
    const list: Edge[] = edges.get(from) ?? [];
    list.push({ from, to: `${bx},${bz}`, start, used: false });
    edges.set(from, list);
  };
  for (let row: number = 0; row < zoneRows(zone); row += 1) {
    yield;
    for (let column: number = 0; column < zoneColumns(zone); column += 1) {
      if (!isFloorCell(zone, column, row)) continue;
      if (!isFloorCell(zone, column, row - 1)) add(column, row, column, row, column + 1, row);
      if (!isFloorCell(zone, column + 1, row)) add(column, row, column + 1, row, column + 1, row + 1);
      if (!isFloorCell(zone, column, row + 1)) add(column, row, column + 1, row + 1, column, row + 1);
      if (!isFloorCell(zone, column - 1, row)) add(column, row, column, row + 1, column, row);
    }
  }
  return edges;
}

function* chains(zone: ZoneDef): Work<Corner[][]> {
  const edges: Map<string, Edge[]> = yield* edgesOf(zone);
  const loops: Corner[][] = [];
  for (const list of edges.values()) {
    for (const first of list) {
      if (first.used) continue;
      const loop: Corner[] = [];
      let edge: Edge | undefined = first;
      while (edge !== undefined && !edge.used) {
        edge.used = true;
        loop.push(edge.start);
        edge = edges.get(edge.to)?.find((next: Edge): boolean => !next.used);
      }
      loops.push(loop);
    }
  }
  return loops;
}

function resampled(loop: readonly Corner[], step: number): Corner[] {
  const points: Corner[] = [];
  loop.forEach((from: Corner, index: number): void => {
    const to: Corner = loop[(index + 1) % loop.length] ?? from;
    const count: number = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.z - from.z) / step));
    for (let i: number = 0; i < count; i += 1) {
      const t: number = i / count;
      points.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, foot: from.foot + (to.foot - from.foot) * t });
    }
  });
  return points;
}

function smoothed(points: readonly Corner[], reach: number): Corner[] {
  const count: number = points.length;
  return points.map((point: Corner, index: number): Corner => {
    let x: number = 0;
    let z: number = 0;
    let foot: number = 0;
    let weight: number = 0;
    for (let offset: number = -reach; offset <= reach; offset += 1) {
      const near: Corner = points[(index + offset + count) % count] ?? point;
      const share: number = reach + 1 - Math.abs(offset);
      x += near.x * share;
      z += near.z * share;
      foot += near.foot * share;
      weight += share;
    }
    return { x: x / weight, z: z / weight, foot: foot / weight };
  });
}

function facingOut(points: readonly Corner[]): OutlinePoint[] {
  let along: number = 0;
  return points.map((point: Corner, index: number): OutlinePoint => {
    const before: Corner = points[(index - 1 + points.length) % points.length] ?? point;
    const after: Corner = points[(index + 1) % points.length] ?? point;
    const dx: number = after.x - before.x;
    const dz: number = after.z - before.z;
    const length: number = Math.max(Math.hypot(dx, dz), Number.EPSILON);
    along += Math.hypot(point.x - before.x, point.z - before.z);
    return { x: point.x, z: point.z, outX: dz / length, outZ: -dx / length, foot: point.foot, along };
  });
}

export function* caveOutlines(zone: ZoneDef): Work<OutlinePoint[][]> {
  const outlines: OutlinePoint[][] = [];
  for (const loop of yield* chains(zone)) {
    let points: Corner[] = resampled(loop, CAVE_OUTLINE.step);
    if (points.length * CAVE_OUTLINE.step < CAVE_OUTLINE.leastLength) continue;
    for (let pass: number = 0; pass < CAVE_OUTLINE.passes; pass += 1) {
      yield;
      points = smoothed(points, CAVE_OUTLINE.smoothing);
    }
    outlines.push(facingOut(points));
  }
  return outlines;
}
