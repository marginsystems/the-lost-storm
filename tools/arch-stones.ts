import type { Rng } from '../sim/rng.ts';
import { createRng } from '../sim/rng.ts';
import type { Plane, Wear } from './cut-stone.ts';
import { side, wornStone } from './cut-stone.ts';
import type { Point } from './round-model.ts';

export type Dress = 'Main' | 'Highlights';

export interface ArchStone {
  readonly dress: Dress;
  readonly planes: readonly Plane[];
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly low: number;
  readonly high: number;
  readonly deep: number;
}

export const ARCH = {
  seed: 20261224,
  spring: 3.2,
  inner: 2.17,
  outer: 2.76,
  longer: 0.07,
  stones: 15,
  stub: 2,
  broken: 6,
  ringDeep: 0.23,
  overlap: 0.006,
  highlights: 0.34,
  plinth: { left: 2.1, right: 3, high: 0.36, deep: 0.25 },
  impost: { left: 2.1, right: 3, high: 0.22, deep: 0.24 },
  shaft: { left: 2.17, right: 2.94, deep: 0.21, courses: 7, uneven: 0.12, split: 0.38, splitSway: 0.24, sway: 0.03 },
  haunch: { high: 0.42, deep: 0.2, seated: 0.04, torn: 2 },
} as const;

const HAUNCH: readonly (readonly [number, number])[] = [
  [-2.94, -2.5],
  [-2.96, -2.4],
  [-2.92, -2.2],
  [-2.62, -1.9],
  [-2.26, -1.5],
  [-1.74, -0.85],
];

const STUMP: readonly (readonly [number, number])[] = [
  [2.5, 2.95],
  [2.44, 2.82],
];

const WORN: Wear = { least: 0.012, most: 0.034, lean: 0.023, chips: 1, chipLeast: 0.03, chipMost: 0.1 };

const TORN: Wear = { least: 0.016, most: 0.044, lean: 0.06, chips: 3, chipLeast: 0.08, chipMost: 0.2 };

function dressOf(dice: Rng): Dress {
  return dice.chance(ARCH.highlights) ? 'Highlights' : 'Main';
}

function block({ left, right, low, high, deep }: Box, wear: Wear, dice: Rng): ArchStone {
  const middle: Point = [(left + right) / 2, (low + high) / 2, 0];
  const sides: readonly Plane[] = [
    side([-1, 0, 0], [left, 0, 0]),
    side([1, 0, 0], [right, 0, 0]),
    side([0, -1, 0], [0, Math.max(0, low - ARCH.overlap), 0], 'hidden'),
    side([0, 1, 0], [0, high, 0]),
    side([0, 0, -1], [0, 0, -deep]),
    side([0, 0, 1], [0, 0, deep]),
  ];
  return { dress: dressOf(dice), planes: wornStone(sides, middle, wear, dice) };
}

function around(dice: Rng, sway: number): number {
  return dice.range(-sway / 2, sway / 2);
}

function placed(box: Box, right: boolean): Box {
  return right ? box : { ...box, left: -box.right, right: -box.left };
}

function pillar(right: boolean, dice: Rng): ArchStone[] {
  const { plinth, impost, shaft, spring }: typeof ARCH = ARCH;
  const stones: ArchStone[] = [block(placed({ ...plinth, low: 0, high: plinth.high }, right), WORN, dice)];
  const heights: readonly number[] = Array.from({ length: shaft.courses }, (): number => 1 + around(dice, shaft.uneven * 2));
  const total: number = heights.reduce((sum: number, height: number): number => sum + height, 0);
  let low: number = plinth.high;
  heights.forEach((height: number, course: number): void => {
    const high: number = low + (height / total) * (spring - impost.high - plinth.high);
    const left: number = shaft.left + around(dice, shaft.sway);
    const end: number = shaft.right + around(dice, shaft.sway);
    const deep: number = shaft.deep + around(dice, shaft.sway);
    if (course % 2 === 0) {
      stones.push(block(placed({ left, right: end, low, high, deep }, right), WORN, dice));
    } else {
      const share: number = shaft.split + dice.next() * shaft.splitSway;
      const cut: number = left + (end - left) * share;
      stones.push(block(placed({ left, right: cut, low, high, deep }, right), WORN, dice));
      stones.push(block(placed({ left: cut, right: end, low, high, deep: deep - around(dice, shaft.sway) }, right), WORN, dice));
    }
    low = high;
  });
  stones.push(block(placed({ ...impost, low: spring - impost.high, high: spring }, right), WORN, dice));
  return stones;
}

export function ringStands(index: number): boolean {
  return index < ARCH.stub || index >= ARCH.broken;
}

function voussoir(index: number, dice: Rng): ArchStone {
  const step: number = Math.PI / ARCH.stones;
  const from: number = index * step;
  const to: number = from + step;
  const middle: number = from + step / 2;
  const out: Point = [Math.cos(middle), Math.sin(middle), 0];
  const outer: number = ARCH.outer - (index % 2 === 0 ? 0 : ARCH.longer) + around(dice, ARCH.longer / 2);
  const deep: number = ARCH.ringDeep + around(dice, ARCH.shaft.sway);
  const centre: Point = [0, ARCH.spring, 0];
  const reach = (radius: number): Point => [out[0] * radius, ARCH.spring + out[1] * radius, 0];
  const torn: boolean = !ringStands(index - 1) || !ringStands(index + 1);
  const sides: readonly Plane[] = [
    side([-out[0], -out[1], 0], reach(ARCH.inner)),
    side(out, reach(outer)),
    side([Math.sin(from), -Math.cos(from), 0], centre, ringStands(index - 1) ? 'joint' : 'open'),
    side([-Math.sin(to), Math.cos(to), 0], centre, ringStands(index + 1) ? 'hidden' : 'open'),
    side([0, 0, -1], [0, 0, -deep]),
    side([0, 0, 1], [0, 0, deep]),
  ];
  return { dress: dressOf(dice), planes: wornStone(sides, reach((ARCH.inner + outer) / 2), torn ? TORN : WORN, dice) };
}

function haunch(rows: readonly (readonly [number, number])[], dice: Rng): ArchStone[] {
  return rows.map(([left, right]: readonly [number, number], row: number): ArchStone => {
    const low: number = ARCH.spring + row * ARCH.haunch.high;
    const last: boolean = row >= rows.length - ARCH.haunch.torn;
    return block({ left, right, low: low - ARCH.haunch.seated, high: low + ARCH.haunch.high, deep: ARCH.haunch.deep + around(dice, ARCH.shaft.sway) }, last ? TORN : WORN, dice);
  });
}

export function archStones(): readonly ArchStone[] {
  const dice: Rng = createRng(ARCH.seed);
  const ring: number[] = Array.from({ length: ARCH.stones }, (_: unknown, index: number): number => index).filter(ringStands);
  return [...pillar(false, dice), ...pillar(true, dice), ...ring.map((index: number): ArchStone => voussoir(index, dice)), ...haunch(HAUNCH, dice), ...haunch(STUMP, dice)];
}
