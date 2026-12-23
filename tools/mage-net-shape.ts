import { Vector3 } from 'three';
import type { ClothPart, Soup } from './mage-cloth-shape.ts';
import { addVertex, emptyPart, outermost, radians, smooth, within } from './mage-cloth-shape.ts';

export const NET = {
  lift: 0.0017,
  reach: 0.16,
  slice: 0.012,
  rowHeight: 0.014,
  columns: 28,
  edgeStep: 0.002,
  band: 0.013,
  bandLift: 0.0009,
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

export interface NetPlan {
  readonly side: LegSide;
  readonly top: number;
  readonly floor: number;
  readonly boot: Soup | null;
  readonly material: string;
}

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

export function legCentre(leg: Soup, height: number): Vector3 {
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
}

function outAt(side: LegSide, column: number): Vector3 {
  const turn: number = radians((side === 'left' ? -90 : 90) + ((column % NET.columns) * 360) / NET.columns);
  return new Vector3(Math.sin(turn), 0, Math.cos(turn));
}

function reachAt(leg: Soup, centre: Vector3, out: Vector3): number {
  const { reach } = NET;
  const slice: Soup = within(leg, new Vector3(centre.x - reach, centre.y, centre.z - reach), new Vector3(centre.x + reach, centre.y, centre.z + reach));
  return outermost(slice, centre, out, reach);
}

export function bootTop(leg: Soup, boot: Soup, out: Vector3, from: number, floor: number): number {
  for (let height: number = from; height > floor; height -= NET.edgeStep) if (reachAt(boot, legCentre(leg, height), out) > 0) return height;
  return floor;
}

function onLeg(leg: Soup, out: Vector3, height: number, lift: number = NET.lift): Vector3 {
  const centre: Vector3 = legCentre(leg, height);
  const far: number = reachAt(leg, centre, out);
  if (far === 0) throw new Error(`The leg is open at ${height}`);
  return centre.addScaledVector(out, far + lift);
}

function addFaces(part: ClothPart, first: number, rows: number): void {
  const { columns } = NET;
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const at: number = first + row * (columns + 1) + column;
      const under: number = at + columns + 1;
      part.indices.push(at, under, at + 1, at + 1, under, under + 1);
    }
  }
}

function addBand(part: ClothPart, leg: Soup, side: LegSide, top: number): void {
  const { columns, lift, band, bandLift } = NET;
  const first: number = part.positions.length / 3;
  for (const height of [top + band, top]) {
    for (let column: number = 0; column <= columns; column += 1) {
      const out: Vector3 = outAt(side, column);
      addVertex(part, onLeg(leg, out, height, lift + bandLift), out, 0, 0);
    }
  }
  addFaces(part, first, 1);
}

export function netLeg(skin: Soup, plan: NetPlan): ClothPart {
  const { columns, meshesAround, meshHeight, rowHeight } = NET;
  const { side, top, floor } = plan;
  const leg: Soup = legOnly(skin, side);
  const boot: Soup | null = plan.boot === null ? null : legOnly(plan.boot, side);
  const rows: number = Math.ceil((top - floor) / rowHeight);
  const strips: readonly (readonly Vector3[])[] = Array.from({ length: columns }, (_: unknown, column: number): readonly Vector3[] => {
    const out: Vector3 = outAt(side, column);
    const end: number = boot === null ? floor : bootTop(leg, boot, out, top, floor);
    return Array.from({ length: rows + 1 }, (_row: unknown, row: number): Vector3 => onLeg(leg, out, top - ((top - end) * row) / rows));
  });
  const place = (row: number, column: number): Vector3 => {
    const found: Vector3 | undefined = strips[((column % columns) + columns) % columns]?.[Math.min(rows, Math.max(0, row))];
    if (found === undefined) throw new Error(`No net at ${row}, ${column}`);
    return found;
  };
  const part: ClothPart = emptyPart(plan.material);
  for (let row: number = 0; row <= rows; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const at: Vector3 = place(row, column);
      const around: Vector3 = place(row, column + 1).clone().sub(place(row, column - 1));
      const down: Vector3 = place(row + 1, column).clone().sub(place(row - 1, column));
      addVertex(part, at, down.cross(around).normalize(), (column * meshesAround) / columns, (top - at.y) / meshHeight);
    }
  }
  addFaces(part, 0, rows);
  addBand(part, leg, side, top);
  return part;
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
