import type { Vector3 } from 'three';
import { placesOf, pointAt, type Sheet } from './mage-piping-shape.ts';

const FLAT: number = 0.02;
const HAIRLINE: number = 0.0005;

type Loop = readonly number[];

function need<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

function openWays({ positions, indices }: Sheet): Map<number, number[]> {
  const places: readonly string[] = placesOf(positions);
  const first: Map<string, number> = new Map<string, number>();
  for (const [index, place] of places.entries()) if (!first.has(place)) first.set(place, index);
  const corner = (slot: number): number => need(first.get(places[indices[slot] ?? -1] ?? ''), 'corner');
  const ways: Map<number, number[]> = new Map<number, number[]>();
  const met = (from: number, to: number): boolean => {
    const known: number[] = ways.get(from) ?? [];
    const at: number = known.indexOf(to);
    if (at >= 0) known.splice(at, 1);
    return at >= 0;
  };
  for (let slot: number = 0; slot < indices.length; slot += 3) {
    for (let side: number = 0; side < 3; side += 1) {
      const [from, to] = [corner(slot + side), corner(slot + ((side + 1) % 3))];
      if (from !== to && !met(to, from)) ways.set(from, [...(ways.get(from) ?? []), to]);
    }
  }
  return ways;
}

export function openLoops(sheet: Sheet): readonly Loop[] {
  const ways: Map<number, number[]> = openWays(sheet);
  const loops: Loop[] = [];
  for (const start of ways.keys()) {
    const path: number[] = [start];
    for (let to: number | undefined = ways.get(start)?.pop(); to !== undefined; to = ways.get(to)?.pop()) {
      const seen: number = path.indexOf(to);
      if (seen < 0) {
        path.push(to);
        continue;
      }
      loops.push(path.slice(seen));
      path.length = seen + 1;
    }
  }
  return loops;
}

function isCrack({ positions }: Sheet, loop: Loop): boolean {
  const points: readonly Vector3[] = loop.map((index: number): Vector3 => pointAt(positions, index));
  const middle: Vector3 = pointAt(positions, need(loop[0], 'loop'));
  const area: Vector3 = middle.clone().set(0, 0, 0);
  let round: number = 0;
  for (const [index, from] of points.entries()) {
    const to: Vector3 = need(points[(index + 1) % points.length], 'point');
    round += from.distanceTo(to);
    area.add(from.clone().sub(middle).cross(to.clone().sub(middle)));
  }
  return area.length() / 2 < FLAT * round ** 2;
}

function filled({ positions }: Sheet, loop: Loop): readonly number[] {
  const left: number[] = [...loop];
  const made: number[] = [];
  const beside = (at: number, step: number): number => need(left[(at + step + left.length) % left.length], 'corner');
  while (left.length >= 3) {
    const spans: readonly number[] = left.map((_: number, at: number): number => pointAt(positions, beside(at, -1)).distanceTo(pointAt(positions, beside(at, 1))));
    const tip: number = spans.indexOf(Math.min(...spans));
    made.push(beside(tip, 1), beside(tip, 0), beside(tip, -1));
    left.splice(tip, 1);
  }
  return made;
}

export function metRims(sheet: Sheet): number[] {
  const places: readonly string[] = placesOf(sheet.positions);
  const settled: Map<string, Vector3> = new Map<string, Vector3>();
  const kept: Vector3[] = [];
  for (const loop of openLoops(sheet).toReversed()) {
    const ends: readonly Vector3[] = loop.map((index: number): Vector3 => {
      const here: Vector3 = pointAt(sheet.positions, index);
      const near: Vector3 = kept.reduce((best: Vector3, other: Vector3): Vector3 => (other.distanceTo(here) < (best === here ? HAIRLINE : best.distanceTo(here)) ? other : best), here);
      settled.set(need(places[index], 'place'), near);
      return near;
    });
    kept.push(...ends);
  }
  return places.flatMap((place: string, index: number): number[] => (settled.get(place) ?? pointAt(sheet.positions, index)).toArray());
}

export function sealed(sheet: Sheet): number[] {
  return [...sheet.indices, ...openLoops(sheet).filter((loop: Loop): boolean => isCrack(sheet, loop)).flatMap((loop: Loop): readonly number[] => filled(sheet, loop))];
}

export function mended<T extends Sheet>(part: T): T {
  const positions: number[] = metRims(part);
  return { ...part, positions, indices: sealed({ positions, indices: part.indices }) };
}
