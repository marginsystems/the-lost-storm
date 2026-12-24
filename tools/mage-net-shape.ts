import { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { outermost, radians, smooth, within } from './mage-cloth-shape.ts';

export const NET = {
  top: 0.785,
  lift: 0.0026,
  reach: 0.16,
  slice: 0.012,
  columns: 44,
  meshesAround: 16,
  meshHeight: 0.031,
  strand: 0.052,
  knot: 0.105,
  soft: 0.03,
  shade: 0.075,
  shadeDepth: 0.2,
  strandColour: [15, 13, 19],
} as const;

export type LegSide = 'left' | 'right';

function onSide(side: LegSide, x: number): boolean {
  return side === 'left' ? x > 0 : x < 0;
}

export function legOnly(soup: Soup, side: LegSide): Soup {
  const kept: number[] = [];
  for (let at: number = 0; at < soup.corners.length; at += 9) {
    const face: readonly number[] = [...soup.corners.subarray(at, at + 9)];
    if ([0, 3, 6].every((corner: number): boolean => onSide(side, face[corner] ?? 0))) kept.push(...face);
  }
  return { corners: Float64Array.from(kept) };
}

function remembered<T>(measure: (leg: Soup, height: number) => T): (leg: Soup, height: number) => T {
  const known: WeakMap<Soup, Map<number, T>> = new WeakMap<Soup, Map<number, T>>();
  return (leg: Soup, height: number): T => {
    const heights: Map<number, T> = known.get(leg) ?? new Map<number, T>();
    known.set(leg, heights);
    const found: T = heights.get(height) ?? measure(leg, height);
    heights.set(height, found);
    return found;
  };
}

export const sliceAt: (leg: Soup, height: number) => Soup = remembered((leg: Soup, height: number): Soup => within(leg, new Vector3(-1, height, -1), new Vector3(1, height, 1)));

const middleAt: (leg: Soup, height: number) => Vector3 = remembered((leg: Soup, height: number): Vector3 => {
  const { slice } = NET;
  const near: Soup = within(leg, new Vector3(-1, height - slice, -1), new Vector3(1, height + slice, 1));
  const low: Vector3 = new Vector3(Infinity, height, Infinity);
  const high: Vector3 = new Vector3(-Infinity, height, -Infinity);
  for (let at: number = 0; at < near.corners.length; at += 3) {
    const x: number = near.corners[at] ?? 0;
    const z: number = near.corners[at + 2] ?? 0;
    low.set(Math.min(low.x, x), height, Math.min(low.z, z));
    high.set(Math.max(high.x, x), height, Math.max(high.z, z));
  }
  if (high.x < low.x) throw new Error(`No leg at ${height}`);
  return low.add(high).multiplyScalar(0.5).setY(height);
});

export function legCentre(leg: Soup, height: number): Vector3 {
  return middleAt(leg, height).clone();
}

export function outAt(side: LegSide, column: number): Vector3 {
  const turn: number = radians((side === 'left' ? -90 : 90) + ((column % NET.columns) * 360) / NET.columns);
  return new Vector3(Math.sin(turn), 0, Math.cos(turn));
}

function reachAt(leg: Soup, centre: Vector3, out: Vector3): number {
  return outermost(sliceAt(leg, centre.y), centre, out, NET.reach);
}

export function onLeg(leg: Soup, out: Vector3, height: number, lift: number): Vector3 | null {
  const centre: Vector3 = legCentre(leg, height);
  const far: number = reachAt(leg, centre, out);
  return far === 0 ? null : centre.addScaledVector(out, far + lift);
}

export function addFaces(part: ClothPart, first: number, rows: number): void {
  const { columns } = NET;
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const at: number = first + row * (columns + 1) + column;
      const under: number = at + columns + 1;
      part.indices.push(at, under, at + 1, at + 1, under, under + 1);
    }
  }
}

function away(value: number): number {
  const part: number = value - Math.floor(value);
  return Math.min(part, 1 - part);
}

export function strandDistance(u: number, v: number): number {
  return Math.min(away(u + v), away(u - v)) / Math.SQRT2;
}

export function strandShare(u: number, v: number): number {
  const { strand, knot, soft } = NET;
  const crossing: number = Math.min(Math.hypot(away(u), away(v)), Math.hypot(away(u + 0.5), away(v + 0.5)));
  return Math.max(1 - smooth(strand - soft, strand + soft, strandDistance(u, v)), 1 - smooth(knot - soft, knot + soft, crossing));
}

export function netPixels(size: number): Uint8Array {
  const { strand, shade, shadeDepth, strandColour } = NET;
  const pixels: Uint8Array = new Uint8Array(size * size * 3);
  for (let y: number = 0; y < size; y += 1) {
    for (let x: number = 0; x < size; x += 1) {
      const u: number = (x + 0.5) / size;
      const v: number = (y + 0.5) / size;
      const held: number = strandShare(u, v);
      const skin: number = 255 * (1 - shadeDepth * (1 - smooth(strand, strand + shade, strandDistance(u, v))));
      for (const [channel, colour] of strandColour.entries()) pixels[(y * size + x) * 3 + channel] = Math.round(skin + (colour - skin) * held);
    }
  }
  return pixels;
}
