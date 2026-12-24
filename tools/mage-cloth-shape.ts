import type { Vector3 } from 'three';

export interface ClothPart {
  readonly material: string;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly indices: number[];
}

export interface Soup {
  readonly corners: Float64Array;
}

export function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function smooth(from: number, to: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export interface TuckPlan {
  readonly shown: number;
  readonly hidden: number;
  readonly in: number;
}

export function tuckedIn({ positions, normals }: Pick<ClothPart, 'positions' | 'normals'>, { shown, hidden, in: deep }: TuckPlan): number[] {
  return positions.map((value: number, at: number): number => value - (normals[at] ?? 0) * deep * smooth(shown, hidden, positions[at - (at % 3) + 1] ?? 0));
}

const GRAZE: number = 1e-9;

export function outermost(soup: Soup, from: Vector3, towards: Vector3, limit: number): number {
  const { corners } = soup;
  let furthest: number = 0;
  for (let at: number = 0; at < corners.length; at += 9) {
    const ax: number = corners[at] ?? 0;
    const ay: number = corners[at + 1] ?? 0;
    const az: number = corners[at + 2] ?? 0;
    const e1x: number = (corners[at + 3] ?? 0) - ax;
    const e1y: number = (corners[at + 4] ?? 0) - ay;
    const e1z: number = (corners[at + 5] ?? 0) - az;
    const e2x: number = (corners[at + 6] ?? 0) - ax;
    const e2y: number = (corners[at + 7] ?? 0) - ay;
    const e2z: number = (corners[at + 8] ?? 0) - az;
    const px: number = towards.y * e2z - towards.z * e2y;
    const py: number = towards.z * e2x - towards.x * e2z;
    const pz: number = towards.x * e2y - towards.y * e2x;
    const det: number = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const tx: number = from.x - ax;
    const ty: number = from.y - ay;
    const tz: number = from.z - az;
    const u: number = (tx * px + ty * py + tz * pz) / det;
    if (u < -GRAZE || u > 1 + GRAZE) continue;
    const qx: number = ty * e1z - tz * e1y;
    const qy: number = tz * e1x - tx * e1z;
    const qz: number = tx * e1y - ty * e1x;
    const v: number = (towards.x * qx + towards.y * qy + towards.z * qz) / det;
    if (v < -GRAZE || u + v > 1 + GRAZE) continue;
    const distance: number = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (distance > furthest && distance < limit) furthest = distance;
  }
  return furthest;
}

export function within(soup: Soup, low: Vector3, high: Vector3): Soup {
  const { corners } = soup;
  const floor: readonly number[] = low.toArray();
  const roof: readonly number[] = high.toArray();
  const kept: number[] = [];
  for (let at: number = 0; at < corners.length; at += 9) {
    const meets: boolean = floor.every((least: number, axis: number): boolean => {
      const a: number = corners[at + axis] ?? 0;
      const b: number = corners[at + 3 + axis] ?? 0;
      const c: number = corners[at + 6 + axis] ?? 0;
      return Math.max(a, b, c) >= least && Math.min(a, b, c) <= (roof[axis] ?? 0);
    });
    if (meets) for (let slot: number = 0; slot < 9; slot += 1) kept.push(corners[at + slot] ?? 0);
  }
  return { corners: Float64Array.from(kept) };
}

export function emptyPart(material: string): ClothPart {
  return { material, positions: [], normals: [], uvs: [], indices: [] };
}

export function addVertex(part: ClothPart, at: Vector3, normal: Vector3, u: number, v: number): void {
  part.positions.push(at.x, at.y, at.z);
  part.normals.push(normal.x, normal.y, normal.z);
  part.uvs.push(u, v);
}
