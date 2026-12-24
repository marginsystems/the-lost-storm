import type { Vector3 } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { smooth } from './mage-cloth-shape.ts';
import { aimAt, settled, wallAlong, type Aim, type HoodRoom, type Settling } from './mage-hood-fit.ts';
import { placesOf } from './mage-piping-shape.ts';

export interface HoodPlan {
  readonly piece: string;
  readonly material: string;
  readonly room: HoodRoom;
}

export const HOODS: readonly HoodPlan[] = [
  { piece: 'Mage_Penitent_Cowl', material: 'cloth', room: { wider: 0.12, higher: 0.004 } },
  { piece: 'Mage_Wayfarer_Hood', material: 'leather', room: { wider: 0.22, higher: 0.009 } },
];

export const UNDER_HOOD = {
  long: 1.2,
  cap: { low: 1.38, behind: -0.075 },
  locks: { from: 1.4, floor: 1.324 },
  gap: { snug: 0.003, loose: 0.01, low: 1.34, high: 1.4 },
  ease: 0.008,
} as const;

export interface HairSheet {
  readonly points: readonly Vector3[];
  readonly indices: readonly number[];
}

export interface HoodHair {
  readonly kept: readonly number[];
  readonly places: readonly Vector3[];
  readonly indices: readonly number[];
}

export function locksOf({ points, indices }: HairSheet): readonly number[] {
  const parent: number[] = points.map((_: Vector3, index: number): number => index);
  const find = (index: number): number => {
    let at: number = index;
    while (parent[at] !== undefined && parent[at] !== at) at = parent[at] ?? at;
    parent[index] = at;
    return at;
  };
  const first: Map<string, number> = new Map<string, number>();
  for (const [index, place] of placesOf(points.flatMap((point: Vector3): readonly number[] => point.toArray())).entries()) {
    const same: number | undefined = first.get(place);
    if (same === undefined) first.set(place, index);
    else parent[find(index)] = find(same);
  }
  for (let slot: number = 0; slot < indices.length; slot += 1) parent[find(indices[slot] ?? 0)] = find(indices[slot - (slot % 3)] ?? 0);
  return points.map((_: Vector3, index: number): number => find(index));
}

export function shortened(height: number, lowest: number): number {
  const { from, floor }: { readonly from: number; readonly floor: number } = UNDER_HOOD.locks;
  return height >= from || lowest >= floor ? height : from - ((from - height) * (from - floor)) / (from - lowest);
}

export function inside(at: Vector3, walls: readonly Soup[]): Vector3 {
  const { snug, loose, low, high } = UNDER_HOOD.gap;
  const aim: Aim = aimAt(at);
  const room: Settling = { gap: loose + (snug - loose) * smooth(low, high, at.y), ease: UNDER_HOOD.ease };
  return aim.from.clone().addScaledVector(aim.way, settled(aim.far, Math.min(...walls.map((soup: Soup): number => wallAlong(soup, aim))), room));
}

export function hairUnder(hair: HairSheet, walls: readonly Soup[]): HoodHair {
  const { points, indices } = hair;
  const locks: readonly number[] = locksOf(hair);
  const lowest: Map<number, number> = new Map<number, number>();
  for (const [index, { y }] of points.entries()) lowest.set(locks[index] ?? 0, Math.min(y, lowest.get(locks[index] ?? 0) ?? Infinity));
  const endOf = (corner: number): number => lowest.get(locks[corner] ?? 0) ?? 0;
  const pointOf = (corner: number): Vector3 => {
    const point: Vector3 | undefined = points[corner];
    if (point === undefined) throw new Error(`No hair at corner ${corner}`);
    return point;
  };
  const under = (corners: readonly number[]): boolean => {
    const { low, behind } = UNDER_HOOD.cap;
    const places: readonly Vector3[] = corners.map(pointOf);
    return places.every(({ z }: Vector3): boolean => z < behind) || (corners.every((corner: number): boolean => endOf(corner) < UNDER_HOOD.long) && places.some(({ y }: Vector3): boolean => y < low));
  };
  const order: number[] = [];
  const kept: number[] = [];
  const moved: Map<number, number> = new Map<number, number>();
  for (let face: number = 0; face < indices.length; face += 3) {
    const corners: readonly number[] = indices.slice(face, face + 3);
    if (under(corners)) continue;
    for (const corner of corners) {
      const at: number = moved.get(corner) ?? kept.length;
      if (at === kept.length) {
        kept.push(corner);
        moved.set(corner, at);
      }
      order.push(at);
    }
  }
  const places: readonly Vector3[] = kept.map((corner: number): Vector3 => {
    const point: Vector3 = pointOf(corner);
    const end: number = endOf(corner);
    return inside(end < UNDER_HOOD.long ? point : point.clone().setY(shortened(point.y, end)), walls);
  });
  return { kept, places, indices: order };
}
