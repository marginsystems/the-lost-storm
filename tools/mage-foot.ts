import { Vector3 } from 'three';
import { radians, smooth } from './mage-cloth-shape.ts';
import { mix, need, steps, type Cloth } from './mage-tailor.ts';

type Flat = readonly [z: number, y: number];

export interface FootSection {
  readonly front: Flat;
  readonly back: Flat;
  readonly half: number;
  readonly belly: number;
  readonly square: number;
}

export type Last = readonly FootSection[];

export interface ToePlan {
  readonly long: number;
  readonly half: number;
  readonly high: number;
  readonly low: number;
  readonly spring: number;
  readonly taper: number;
  readonly blunt: number;
}

export const FOOT = {
  middle: 0.0548,
  inwards: { from: 0.05, to: 0.112, by: -0.0022 },
  round: 2.1,
  columns: 40,
  ankle: [
    { at: [0.0985, -0.0245], size: 0.0095, out: 0.0024, side: 1 },
    { at: [0.1045, -0.0165], size: 0.0095, out: 0.002, side: -1 },
  ],
  toe: { start: 0.0705, belly: 0.36, tip: 0.13, lean: 0.004, square: 3, turns: [0, 24, 44, 60, 73, 83, 90] },
} as const;

function section(front: Flat, back: Flat, half: number, belly: number = 0.5, square: number = 2.1): FootSection {
  return { front, back, half, belly, square };
}

const ANKLE_TO_BALL: Last = [
  section([0.0036, 0.2], [-0.0462, 0.2], 0.0236),
  section([0.0004, 0.18], [-0.0454, 0.18], 0.0219),
  section([-0.0028, 0.16], [-0.0448, 0.16], 0.0206),
  section([-0.0044, 0.141], [-0.0444, 0.138], 0.0198),
  section([-0.0034, 0.125], [-0.0454, 0.117], 0.0198),
  section([0.0012, 0.1105], [-0.0484, 0.097], 0.0203, 0.48),
  section([0.0082, 0.0982], [-0.0512, 0.0796], 0.0207, 0.46, 2.2),
  section([0.0158, 0.0876], [-0.0482, 0.0648], 0.0202, 0.44, 2.4),
  section([0.0234, 0.0782], [-0.033, 0.0592], 0.0196, 0.42, 2.6),
  section([0.0308, 0.0694], [-0.0148, 0.0578], 0.0193, 0.42, 2.6),
  section([0.0382, 0.061], [0.0028, 0.0512], 0.0196, 0.42, 2.5),
  section([0.0456, 0.0532], [0.0196, 0.0384], 0.0204, 0.42, 2.5),
  section([0.0532, 0.0462], [0.0362, 0.0222], 0.0215, 0.4, 2.7),
  section([0.061, 0.0402], [0.0522, 0.0092], 0.0223, 0.38, 3),
];

function grown(of: FootSection, lift: number): FootSection {
  const [deep, tall] = [of.front[0] - of.back[0], of.front[1] - of.back[1]];
  const out: number = lift / Math.max(1e-9, Math.hypot(deep, tall));
  return { ...of, front: [of.front[0] + deep * out, of.front[1] + tall * out], back: [of.back[0] - deep * out, of.back[1] - tall * out], half: of.half + lift };
}

export function lastOf(plan: ToePlan, lift: number = 0): Last {
  const { start, belly, tip, lean, square, turns } = FOOT.toe;
  const { spring, taper, blunt } = plan;
  const [long, half, high, low] = [plan.long + lift, plan.half + lift, plan.high + lift, plan.low - lift];
  const cap: Last = turns.map((turn: number): FootSection => {
    const [ahead, left] = [Math.sin(radians(turn)), Math.max(0, Math.cos(radians(turn)))];
    const z: number = start + long * ahead;
    const rise: number = spring * ahead ** 2;
    const middle: number = mix(low, high, mix(belly, tip, ahead)) + rise;
    const thick: number = left ** blunt;
    return section([z - lean * left, middle + (high + rise - middle) * thick], [z, middle - (middle - low - rise) * thick], half * left ** taper, belly, square);
  });
  return [...ANKLE_TO_BALL.map((of: FootSection): FootSection => grown(of, lift)), ...cap];
}

function blend(values: readonly [number, number, number, number], t: number): number {
  const [a, b, c, d] = values;
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

export function eased<T>(list: readonly T[], along: number, read: (from: T) => number): number {
  const end: number = list.length - 1;
  const from: number = Math.min(end - 1, Math.max(0, Math.floor(along)));
  const near = (step: number): number => read(need(list[Math.min(end, Math.max(0, from + step))], 'step'));
  return blend([near(-1), near(0), near(1), near(2)], along - from);
}

export function sectionAt(last: Last, along: number): FootSection {
  return {
    front: [eased(last, along, ({ front }: FootSection): number => front[0]), eased(last, along, ({ front }: FootSection): number => front[1])],
    back: [eased(last, along, ({ back }: FootSection): number => back[0]), eased(last, along, ({ back }: FootSection): number => back[1])],
    half: Math.max(0, eased(last, along, ({ half }: FootSection): number => half)),
    belly: eased(last, along, ({ belly }: FootSection): number => belly),
    square: eased(last, along, ({ square }: FootSection): number => square),
  };
}

export function middleOf(z: number): number {
  const { from, to, by } = FOOT.inwards;
  return FOOT.middle + by * smooth(from, to, z);
}

function ankleBone(side: number, y: number, z: number): number {
  let out: number = 0;
  for (const bone of FOOT.ankle) if (bone.side === side) out += bone.out * Math.exp(-(((y - bone.at[0]) / bone.size) ** 2) - ((z - bone.at[1]) / bone.size) ** 2);
  return out;
}

export function footPoint(last: Last, along: number, turn: number): Vector3 {
  const { front, back, half, belly, square } = sectionAt(last, along);
  const [out, up] = [Math.sin(radians(turn)), Math.cos(radians(turn))];
  const deep: number = Math.hypot(front[0] - back[0], front[1] - back[1]);
  const reach: number = deep * (up >= 0 ? 1 - belly : belly);
  const power: number = up >= 0 ? FOOT.round : square;
  const far: number = half < 1e-6 || reach < 1e-6 ? 0 : (Math.abs(out / half) ** power + Math.abs(up / reach) ** power) ** (-1 / power);
  const share: number = deep < 1e-6 ? belly : belly + (far * up) / deep;
  const [z, y] = [mix(back[0], front[0], share), mix(back[1], front[1], share)];
  const wide: number = far * out;
  return new Vector3(middleOf(z) + wide + Math.sign(wide) * ankleBone(Math.sign(wide), y, z) * Math.min(1, (Math.abs(wide) / Math.max(1e-6, half)) ** 2), y, z);
}

export function turnAt(column: number, columns: number, from: number = -180): number {
  return from + (column * 360) / columns;
}

export function footCloth(last: Last, rows: (turn: number) => readonly number[], from: number = -180): Cloth {
  const { columns } = FOOT;
  const strips: readonly (readonly Vector3[])[] = steps(columns).map((_: number, column: number): readonly Vector3[] => {
    const turn: number = turnAt(column % columns, columns, from);
    return rows(turn).map((along: number): Vector3 => footPoint(last, along, turn));
  });
  const count: number = need(strips[0], 'column').length;
  return { grid: Array.from({ length: count }, (_: unknown, row: number): readonly Vector3[] => strips.map((strip: readonly Vector3[]): Vector3 => need(strip[row], 'row'))), facing: 1 };
}
