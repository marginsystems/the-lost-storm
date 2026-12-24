import type { Rng } from '../sim/rng.ts';
import { createRng } from '../sim/rng.ts';
import type { Face, Point, Shape } from './round-model.ts';

export interface Spire {
  readonly x: number;
  readonly z: number;
  readonly tipX: number;
  readonly tipZ: number;
  readonly radius: number;
  readonly tall: number;
}

export interface Cluster {
  readonly name: string;
  readonly seed: number;
  readonly spires: readonly Spire[];
}

export interface DripMesh extends Shape {
  readonly normals: readonly Point[];
}

type Field = (x: number, y: number, z: number) => number;

interface Grown extends Spire {
  readonly collars: number;
  readonly collarAt: number;
  readonly rills: number;
  readonly rillAt: number;
  readonly twist: number;
}

export const CLUSTERS: readonly Cluster[] = [
  {
    name: 'stalagmite_cluster_a',
    seed: 41,
    spires: [
      { x: 0, z: 0, tipX: 0.19, tipZ: -0.28, radius: 0.52, tall: 3.39 },
      { x: 0.58, z: -0.77, tipX: 0.76, tipZ: -0.59, radius: 0.45, tall: 2.67 },
      { x: -0.04, z: 0.49, tipX: 0.04, tipZ: 0.68, radius: 0.43, tall: 2.48 },
      { x: -1.01, z: 0.13, tipX: -0.94, tipZ: 0.06, radius: 0.41, tall: 2.26 },
      { x: 0.26, z: 0.79, tipX: 0.41, tipZ: 0.82, radius: 0.38, tall: 2.02 },
      { x: -0.35, z: -0.45, tipX: -0.42, tipZ: -0.42, radius: 0.33, tall: 1.55 },
    ],
  },
  {
    name: 'stalagmite_cluster_b',
    seed: 87,
    spires: [
      { x: 0, z: 0, tipX: 0.23, tipZ: -0.02, radius: 0.44, tall: 2.59 },
      { x: -0.4, z: 0.38, tipX: -0.43, tipZ: 0.49, radius: 0.38, tall: 2.01 },
      { x: -0.55, z: -0.24, tipX: -0.49, tipZ: -0.4, radius: 0.37, tall: 1.86 },
      { x: 0.45, z: 0.31, tipX: 0.63, tipZ: 0.47, radius: 0.36, tall: 1.84 },
      { x: 0.06, z: 0.82, tipX: 0.11, tipZ: 0.91, radius: 0.33, tall: 1.55 },
      { x: 0.28, z: -0.63, tipX: 0.39, tipZ: -0.51, radius: 0.3, tall: 1.23 },
      { x: 0.32, z: -0.36, tipX: 0.22, tipZ: -0.46, radius: 0.3, tall: 1.22 },
      { x: -0.29, z: -0.37, tipX: -0.19, tipZ: -0.39, radius: 0.28, tall: 1.03 },
    ],
  },
];

export const DRIPSTONE = {
  cell: 0.066,
  edge: 1.5,
  bottom: -1.5,
  waist: 0.84,
  taper: 0.92,
  tip: 0.075,
  collar: 0.24,
  collarLeast: 2.6,
  collarMost: 4.2,
  collarSharp: 2.4,
  rill: 0.075,
  rillLeast: 5,
  rillMost: 8,
  twist: 0.7,
  merge: 0.12,
  foot: { wide: 0.08, high: 0.3, spread: 0.12 },
  mound: { x: 0.72, z: 0.62, tall: 0.24, merge: 0.3, ripple: 0.05, ripples: 5 },
  slope: 0.004,
  settle: 3,
} as const;

function eased(a: number, b: number, reach: number): number {
  const share: number = Math.max(0, reach - Math.abs(a - b)) / reach;
  return Math.min(a, b) - (share * share * reach) / 4;
}

function grown(spire: Spire, dice: Rng): Grown {
  return {
    ...spire,
    collars: dice.range(DRIPSTONE.collarLeast, DRIPSTONE.collarMost),
    collarAt: dice.range(0, Math.PI * 2),
    rills: Math.round(dice.range(DRIPSTONE.rillLeast, DRIPSTONE.rillMost)),
    rillAt: dice.range(0, Math.PI * 2),
    twist: dice.range(-DRIPSTONE.twist, DRIPSTONE.twist),
  };
}

function spireField(spire: Grown): Field {
  const top: number = spire.tall - DRIPSTONE.tip;
  return (x: number, y: number, z: number): number => {
    const up: number = Math.min(1, Math.max(0, y / top));
    const dx: number = x - spire.x - (spire.tipX - spire.x) * up;
    const dz: number = z - spire.z - (spire.tipZ - spire.z) * up;
    const out: number = Math.hypot(dx, dz);
    const body: number = DRIPSTONE.tip + (spire.radius * DRIPSTONE.waist - DRIPSTONE.tip) * (1 - up) ** DRIPSTONE.taper;
    const drip: number = (0.5 + 0.5 * Math.sin(y * spire.collars * 2 + Math.sin(y * spire.collars * 0.7) + spire.collarAt)) ** DRIPSTONE.collarSharp;
    const rill: number = Math.sin(Math.atan2(dz, dx) * spire.rills + spire.rillAt + y * spire.twist) * DRIPSTONE.rill * (1 - up);
    const foot: number = y > 0 ? DRIPSTONE.foot.wide * Math.exp(-y / DRIPSTONE.foot.high) : DRIPSTONE.foot.wide - y * DRIPSTONE.foot.spread;
    const wide: number = body * (1 + DRIPSTONE.collar * (drip - 0.4) + rill) + foot;
    return y > top ? Math.hypot(out, y - top) - DRIPSTONE.tip : (out - wide) * 0.8;
  };
}

export function dripField(cluster: Cluster): Field {
  const dice: Rng = createRng(cluster.seed);
  const spires: readonly Field[] = cluster.spires.map((spire: Spire): Field => spireField(grown(spire, dice)));
  const { mound }: typeof DRIPSTONE = DRIPSTONE;
  return (x: number, y: number, z: number): number => {
    const over: number = Math.max(0, y);
    const round: number = Math.hypot(x / mound.x, over / mound.tall, z / mound.z);
    const steep: number = Math.hypot(x / mound.x ** 2, over / mound.tall ** 2, z / mound.z ** 2);
    const wavy: number = Math.sin(Math.atan2(z, x) * mound.ripples + y) * mound.ripple;
    const heap: number = (steep === 0 ? -mound.tall : (round * (round - 1)) / steep) + wavy;
    const stone: number = spires.reduce((nearest: number, spire: Field): number => eased(nearest, spire(x, y, z), DRIPSTONE.merge), Number.POSITIVE_INFINITY);
    return Math.max(eased(stone, heap, mound.merge), DRIPSTONE.bottom - y);
  };
}

function slopeOf(field: Field, [x, y, z]: Point): Point {
  const step: number = DRIPSTONE.slope;
  const rise: Point = [field(x + step, y, z) - field(x - step, y, z), field(x, y + step, z) - field(x, y - step, z), field(x, y, z + step) - field(x, y, z - step)];
  const long: number = Math.max(Math.hypot(...rise), Number.EPSILON);
  return [rise[0] / long, rise[1] / long, rise[2] / long];
}

function settled(field: Field, start: Point): Point {
  let at: Point = start;
  for (let turn: number = 0; turn < DRIPSTONE.settle; turn += 1) {
    const off: number = field(...at);
    const slope: Point = slopeOf(field, at);
    at = [at[0] - slope[0] * off, Math.max(DRIPSTONE.bottom, at[1] - slope[1] * off), at[2] - slope[2] * off];
  }
  return at;
}

export function dripMesh(cluster: Cluster): DripMesh {
  const field: Field = dripField(cluster);
  const size: number = DRIPSTONE.cell;
  const reach = (of: (spire: Spire) => number): number => Math.max(...cluster.spires.map(of));
  const wide: number = Math.ceil((Math.max(DRIPSTONE.mound.x, reach((spire: Spire): number => Math.max(Math.abs(spire.x), Math.abs(spire.z)) + spire.radius) + DRIPSTONE.foot.wide - DRIPSTONE.bottom * DRIPSTONE.foot.spread) + size * 2) / size);
  const tall: number = Math.ceil((reach((spire: Spire): number => spire.tall) - DRIPSTONE.bottom) / size) + 4;
  const across: number = wide * 2 + 1;
  const along: number = tall + 1;
  const place = (column: number, row: number, slice: number): Point => [(column - wide) * size, DRIPSTONE.bottom - size * DRIPSTONE.edge + row * size, (slice - wide) * size];
  const key = (column: number, row: number, slice: number): number => column + across * (row + along * slice);
  const values: Float32Array = new Float32Array(across * along * across);
  for (let slice: number = 0; slice < across; slice += 1) for (let row: number = 0; row < along; row += 1) for (let column: number = 0; column < across; column += 1) values[key(column, row, slice)] = field(...place(column, row, slice));
  const at = (column: number, row: number, slice: number): number => values[key(column, row, slice)] ?? 1;
  const points: Point[] = [];
  const cells: Map<number, number> = new Map<number, number>();
  const corners: readonly Point[] = [0, 1, 2, 3, 4, 5, 6, 7].map((bits: number): Point => [bits & 1, (bits >> 1) & 1, (bits >> 2) & 1]);
  for (let slice: number = 0; slice < across - 1; slice += 1) {
    for (let row: number = 0; row < along - 1; row += 1) {
      for (let column: number = 0; column < across - 1; column += 1) {
        const inside: readonly Point[] = corners.filter(([dc, dr, ds]: Point): boolean => at(column + dc, row + dr, slice + ds) < 0);
        if (inside.length === 0 || inside.length === corners.length) continue;
        cells.set(key(column, row, slice), points.length);
        const [x, y, z]: Point = place(column, row, slice);
        points.push(settled(field, [x + size / 2, y + size / 2, z + size / 2]));
      }
    }
  }
  const faces: Face[] = [];
  const quad = (a: number | undefined, b: number | undefined, c: number | undefined, d: number | undefined, flip: boolean): void => {
    if (a === undefined || b === undefined || c === undefined || d === undefined) return;
    faces.push(...(flip ? ([[a, c, b], [a, d, c]] satisfies Face[]) : ([[a, b, c], [a, c, d]] satisfies Face[])));
  };
  for (let slice: number = 1; slice < across - 1; slice += 1) {
    for (let row: number = 1; row < along - 1; row += 1) {
      for (let column: number = 1; column < across - 1; column += 1) {
        const here: boolean = at(column, row, slice) < 0;
        const cell = (dc: number, dr: number, ds: number): number | undefined => cells.get(key(column - dc, row - dr, slice - ds));
        if (here !== at(column + 1, row, slice) < 0) quad(cell(0, 1, 1), cell(0, 0, 1), cell(0, 0, 0), cell(0, 1, 0), !here);
        if (here !== at(column, row + 1, slice) < 0) quad(cell(1, 0, 1), cell(1, 0, 0), cell(0, 0, 0), cell(0, 0, 1), !here);
        if (here !== at(column, row, slice + 1) < 0) quad(cell(1, 1, 0), cell(0, 1, 0), cell(0, 0, 0), cell(1, 0, 0), !here);
      }
    }
  }
  return { points, faces, normals: points.map((point: Point): Point => slopeOf(field, point)) };
}
