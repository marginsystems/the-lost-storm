import type { Rng } from '../sim/rng.ts';
import type { Point } from './round-model.ts';

export type Seen = 'open' | 'joint' | 'hidden';

export interface Plane {
  readonly normal: Point;
  readonly at: number;
  readonly kind: 'side' | 'edge' | 'chip';
  readonly seen: Seen;
}

export interface StoneMesh {
  readonly positions: readonly number[];
  readonly normals: readonly number[];
  readonly indices: readonly number[];
}

export interface Wear {
  readonly least: number;
  readonly most: number;
  readonly lean: number;
  readonly chips: number;
  readonly chipLeast: number;
  readonly chipMost: number;
}

const CUT = { reach: 12, touch: 0.00001, opposite: -0.9, chipSway: 0.7, chipBase: 0.5, upright: 0.8, corners: 3 } as const;

function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Point, b: Point): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function mixed(a: Point, b: Point, share: number): Point {
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
}

function unit(a: Point): Point {
  const long: number = Math.hypot(...a);
  return [a[0] / long, a[1] / long, a[2] / long];
}

export function side(normal: Point, through: Point, seen: Seen = 'open'): Plane {
  const outward: Point = unit(normal);
  return { normal: outward, at: dot(outward, through), kind: 'side', seen };
}

function between(planes: readonly Plane[], weights: readonly number[], depth: number, kind: Plane['kind']): Plane {
  let along: Point = [0, 0, 0];
  let at: number = 0;
  planes.forEach((plane: Plane, index: number): void => {
    const weight: number = weights[index] ?? 1;
    along = [along[0] + plane.normal[0] * weight, along[1] + plane.normal[1] * weight, along[2] + plane.normal[2] * weight];
    at += plane.at * weight;
  });
  return { normal: unit(along), at: at / Math.hypot(...along) - depth, kind, seen: 'open' };
}

function meet(a: Plane, b: Plane): boolean {
  return a !== b && dot(a.normal, b.normal) > CUT.opposite;
}

function leaning(plane: Plane, middle: Point, lean: number, dice: Rng): Plane {
  const [x, y, z]: Point = plane.normal;
  const normal: Point = unit([x + dice.range(-lean, lean), y + dice.range(-lean, lean), z + dice.range(-lean, lean)]);
  const gap: number = plane.at - dot(plane.normal, middle);
  return { ...plane, normal, at: dot(normal, middle) + gap };
}

function edgesOf(sides: readonly Plane[], wear: Wear, dice: Rng): Plane[] {
  return sides.flatMap((first: Plane, index: number): Plane[] =>
    sides.slice(index + 1).filter((second: Plane): boolean => meet(first, second)).map((second: Plane): Plane => between([first, second], [1, 1], dice.range(wear.least, wear.most), 'edge')),
  );
}

function chipsOf(sides: readonly Plane[], wear: Wear, dice: Rng): Plane[] {
  const open: readonly Plane[] = sides.filter((plane: Plane): boolean => plane.seen === 'open');
  const corners: Plane[][] = open.flatMap((first: Plane, one: number): Plane[][] =>
    open.flatMap((second: Plane, two: number): Plane[][] =>
      two > one && meet(first, second) ? open.filter((third: Plane, three: number): boolean => three > two && meet(first, third) && meet(second, third)).map((third: Plane): Plane[] => [first, second, third]) : [],
    ),
  );
  const cuts: Plane[] = [];
  while (cuts.length < wear.chips && corners.length > 0) {
    const [corner]: Plane[][] = corners.splice(dice.int(0, corners.length - 1), 1);
    if (corner === undefined) break;
    const weights: number[] = corner.map((): number => CUT.chipBase + dice.next() * CUT.chipSway);
    cuts.push(between(corner, weights, dice.range(wear.chipLeast, wear.chipMost), 'chip'));
  }
  return cuts;
}

export function wornStone(sides: readonly Plane[], middle: Point, wear: Wear, dice: Rng): readonly Plane[] {
  const leant: readonly Plane[] = sides.map((plane: Plane): Plane => (plane.seen === 'open' ? leaning(plane, middle, wear.lean, dice) : plane));
  return [...leant, ...edgesOf(leant, wear, dice), ...chipsOf(leant, wear, dice)];
}

function clipped(polygon: readonly Point[], plane: Plane): Point[] {
  return polygon.flatMap((point: Point, index: number): Point[] => {
    const next: Point = polygon[(index + 1) % polygon.length] ?? point;
    const here: number = dot(plane.normal, point) - plane.at;
    const there: number = dot(plane.normal, next) - plane.at;
    const kept: Point[] = here <= 0 ? [point] : [];
    if (here * there < 0) kept.push(mixed(point, next, here / (here - there)));
    return kept;
  });
}

export function faceOf(plane: Plane, planes: readonly Plane[]): readonly Point[] {
  const { normal, at }: Plane = plane;
  const aside: Point = unit(cross(Math.abs(normal[1]) > CUT.upright ? [1, 0, 0] : [0, 1, 0], normal));
  const up: Point = cross(normal, aside);
  const corner = (a: number, b: number): Point => [
    normal[0] * at + (aside[0] * a + up[0] * b) * CUT.reach,
    normal[1] * at + (aside[1] * a + up[1] * b) * CUT.reach,
    normal[2] * at + (aside[2] * a + up[2] * b) * CUT.reach,
  ];
  let polygon: Point[] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  for (const other of planes) if (other !== plane) polygon = clipped(polygon, other);
  return polygon;
}

function normalAt(point: Point, plane: Plane, planes: readonly Plane[]): Point {
  if (plane.kind !== 'edge') return plane.normal;
  const touching: readonly Plane[] = planes.filter((other: Plane): boolean => other.kind !== 'chip' && Math.abs(dot(other.normal, point) - other.at) < CUT.touch);
  const sides: readonly Plane[] = touching.filter((other: Plane): boolean => other.kind === 'side');
  const met: readonly Plane[] = sides.length > 0 ? sides : touching;
  let along: Point = [0, 0, 0];
  for (const { normal } of met) along = [along[0] + normal[0], along[1] + normal[1], along[2] + normal[2]];
  return unit(along);
}

export function stoneMesh(planes: readonly Plane[]): StoneMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const plane of planes) {
    if (plane.seen === 'hidden') continue;
    const polygon: readonly Point[] = faceOf(plane, planes);
    if (polygon.length < CUT.corners) continue;
    const start: number = positions.length / CUT.corners;
    for (const point of polygon) {
      positions.push(...point);
      normals.push(...normalAt(point, plane, planes));
    }
    for (let index: number = 2; index < polygon.length; index += 1) indices.push(start, start + index - 1, start + index);
  }
  return { positions, normals, indices };
}
