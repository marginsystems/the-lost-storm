import type { ClothPart } from './mage-cloth-shape.ts';
import { smooth } from './mage-cloth-shape.ts';
import type { ToePlan } from './mage-foot.ts';
import { ALMOND, FULL, SLIM } from './mage-heel-styles.ts';
import { heelBand, heelOf, onFoot, onHeel, soleOf, type Fitted, type FootPlace, type Pair } from './mage-heels.ts';
import type { BareLeg } from './mage-leg-run.ts';
import { emblem, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { bootOf, clothOf, cordOn, overLeg, plateOn, ribbonOn, ringAt, shellOn, spotOver, type BootPlan, type Over, type PlatePlan } from './mage-shoe-kit.ts';
import { mix, steps, type Spot } from './mage-tailor.ts';

interface Guard {
  readonly top: (side: number) => number;
  readonly bottom: (side: number) => number;
  readonly half: (down: number) => number;
  readonly thick: number;
  readonly ridge: number;
  readonly keel: number;
  readonly across: number;
  readonly along: number;
  readonly middle?: number;
  readonly lift?: number;
}

const EDGING = { long: 14, short: 5, sunk: 0.35 } as const;

function guardPlan({ top, bottom, half, thick, ridge, keel, across, along, middle = 0, lift = 0 }: Guard): PlatePlan {
  return {
    at: (u: number, v: number): FootPlace => ({ along: mix(top(u * 2 - 1), bottom(u * 2 - 1), v), turn: middle + (u * 2 - 1) * half(v) }),
    across, along, lift,
    thick: (u: number, v: number): number => thick + ridge * Math.max(0, 1 - Math.abs(u * 2 - 1) / keel) * Math.sin(Math.PI * mix(0.12, 0.88, v)),
  };
}

function edged(over: Over, material: string, guard: Guard, radius: number): ClothPart {
  const { at }: PlatePlan = guardPlan(guard);
  const { long, short, sunk } = EDGING;
  const [wide, deep]: readonly (readonly number[])[] = [steps(long).slice(0, -1), steps(short).slice(0, -1)];
  const line: readonly FootPlace[] = [
    ...(wide ?? []).map((share: number): FootPlace => at(share, 0)),
    ...(deep ?? []).map((share: number): FootPlace => at(1, share)),
    ...(wide ?? []).map((share: number): FootPlace => at(1 - share, 1)),
    ...(deep ?? []).map((share: number): FootPlace => at(0, 1 - share)),
  ];
  return cordOn(over, material, line, radius, { lift: (guard.lift ?? 0) + guard.thick * sunk, closed: true });
}

function spined(over: Over, material: string, guard: Guard, radius: number, { from, to, pieces }: { readonly from: number; readonly to: number; readonly pieces: number }): ClothPart {
  const { at, thick }: PlatePlan = guardPlan(guard);
  const height = ({ along }: FootPlace): number => {
    const [top, bottom] = [at(0.5, 0).along, at(0.5, 1).along];
    const down: number = (along - top) / (bottom - top);
    return (guard.lift ?? 0) + (typeof thick === 'number' ? thick : thick(0.5, down)) - radius * EDGING.sunk;
  };
  return cordOn(over, material, steps(pieces).map((share: number): FootPlace => at(0.5, mix(from, to, share))), radius, { lift: height });
}

function plated(over: Over, material: string, guard: Guard): ClothPart {
  return clothOf(material, plateOn(over, guardPlan(guard)));
}

interface Lames {
  readonly ends: readonly number[];
  readonly over: number;
  readonly point: number;
  readonly half: number;
  readonly thick: readonly [under: number, edge: number];
}

function lamesOf({ ends, over: lap, point, half, thick }: Lames): readonly PlatePlan[] {
  return ends.slice(1).map((end: number, index: number): PlatePlan => ({
    at: (u: number, v: number): FootPlace => {
      const middle: number = 1 - Math.abs(u * 2 - 1) ** 1.4;
      return { along: mix((ends[index] ?? end) - lap, end, v) + point * middle, turn: (u * 2 - 1) * half };
    },
    across: 16, along: 3,
    thick: (_: number, v: number): number => mix(thick[0], thick[1], v),
  }));
}

function strapped(over: Over, { along, tip, wide, thick }: { readonly along: number; readonly tip: number; readonly wide: number; readonly thick: number }): ClothPart {
  return clothOf('leather', ribbonOn(over, { path: ringAt((turn: number): number => along + tip * Math.cos((turn * Math.PI) / 180)), wide, thick, pieces: 40 }));
}

const IRON = {
  plan: { toe: ALMOND, heel: SLIM, breast: 3.2, topline: [-1.1, -1.05, -0.9, -0.75, -0.7, -0.75, -0.8] } satisfies BootPlan,
  shaft: 0.0031,
  lames: { ends: [5.1, 7.1, 9.2, 11.4, 13.7], over: 0.35, point: 0.75, half: 76, thick: [0.0011, 0.0027] } satisfies Lames,
  cap: { from: 14.6, bend: -1.1, lift: 0.0013, rows: 9 },
  shin: { top: (side: number): number => -9.6 + 2.5 * Math.abs(side) ** 1.25, bottom: (side: number): number => 1.15 - 1.5 * Math.abs(side) ** 1.6, half: (down: number): number => mix(52, 78, smooth(0, 0.8, down)), thick: 0.0019, ridge: 0.0066, keel: 0.8, across: 18, along: 16, lift: 0.0005 } satisfies Guard,
  strap: { tip: 0.3, wide: 0.0092, thick: 0.0018, at: [-6.2, -2.9] },
  buckle: { turn: 104, size: 0.0138, deep: 0.0018 },
  edge: 0.0017,
  rivet: { radius: 0.0026, tall: 0.0017, turn: 66 },
  tip: { from: 0.8, to: 0.985, lift: 0.0007 },
} as const;

function capLine(from: number, bend: number): (turn: number) => number {
  return (turn: number): number => from - bend * (1 - Math.min(1, Math.abs(turn) / 90)) ** 1.4;
}

export function ironHeels(leg: BareLeg): Pair {
  const { plan, shaft, lames, cap, shin, strap, buckle: clasp, edge, rivet, tip } = IRON;
  const over: Over = overLeg(leg, plan.toe, { shaft });
  const fastened = (along: number): Spot => spotOver(over, { along: along + strap.tip * Math.cos((clasp.turn * Math.PI) / 180), turn: clasp.turn }, strap.thick * 0.8);
  return {
    Mage_Shoe_Iron: [
      onFoot(clothOf('leather', bootOf(over, plan))),
      onFoot(clothOf('leather', soleOf(plan))),
      ...strap.at.map((along: number): Fitted => onFoot(strapped(over, { ...strap, along }))),
    ],
    Mage_Shoe_Iron_Steel: [
      onFoot(clothOf('steel', shellOn(over, { from: capLine(cap.from, cap.bend), lift: cap.lift, rows: cap.rows }))),
      ...lamesOf(lames).map((lame: PlatePlan): Fitted => onFoot(clothOf('steel', plateOn(over, lame)))),
      onFoot(plated(over, 'steel', shin)),
      onHeel(clothOf('steel', heelOf(plan))),
    ],
    Mage_Shoe_Iron_Gold: [
      onFoot(edged(over, 'brass', shin, edge)),
      ...strap.at.map((along: number): Fitted => onFoot(emblem('brass', buckle(), fastened(along), { size: clasp.size, deep: clasp.deep }))),
      ...lames.ends.slice(1).flatMap((end: number): readonly Fitted[] => [-1, 1].map((side: number): Fitted => onFoot(stud('brass', spotOver(over, { along: end - 0.55, turn: side * rivet.turn }, lames.thick[1] * 0.8), rivet.radius, rivet.tall)))),
      onHeel(clothOf('brass', heelBand(plan, tip))),
    ],
  };
}

const KNIGHT: ToePlan = { long: 0.0655, half: 0.0216, high: 0.0322, low: 0.0054, spring: 0.0075, taper: 1, blunt: 0.7 };

const BASTION = {
  plan: { toe: KNIGHT, heel: FULL, breast: 3.2, topline: [-13.4, -13.3, -13, -12.6, -12.3, -12.1, -12] } satisfies BootPlan,
  lames: { ends: [3.9, 5.5, 7.3, 9.2, 11.2, 13.5], over: 0.35, point: 0.9, half: 84, thick: [0.0012, 0.0029] } satisfies Lames,
  cap: { from: 14.5, bend: -1.3, lift: 0.0014, rows: 9 },
  shin: { top: (side: number): number => -11.9 + 0.9 * Math.abs(side) ** 1.6, bottom: (side: number): number => 0.5 - 1.7 * Math.abs(side) ** 1.8, half: (down: number): number => mix(86, 96, smooth(0.2, 1, down)), thick: 0.0022, ridge: 0.0082, keel: 0.62, across: 24, along: 22 } satisfies Guard,
  calf: { top: (side: number): number => -11.2 - 0.5 * Math.abs(side) ** 1.6, bottom: (side: number): number => -3.4 + 1.2 * Math.abs(side) ** 2, half: (down: number): number => mix(76, 70, down), thick: 0.0018, ridge: 0.0014, keel: 0.5, across: 18, along: 16, middle: 180 } satisfies Guard,
  cuff: { top: (side: number): number => 1.15 - 1.5 * Math.abs(side) ** 1.8, bottom: (side: number): number => 3.35 + 0.6 * (1 - Math.abs(side) ** 1.4), half: (): number => 100, thick: 0.0021, ridge: 0.0036, keel: 0.62, across: 24, along: 5 } satisfies Guard,
  knee: { top: (side: number): number => -18.7 + 2.6 * Math.abs(side) ** 1.2, bottom: (side: number): number => -11.5 - 2.3 * Math.abs(side) ** 1.2, half: (down: number): number => 66 * Math.sin(Math.PI * mix(0.2, 0.82, down)) ** 0.6, thick: 0.0026, ridge: 0.0148, keel: 1, across: 16, along: 14, lift: 0.0028 } satisfies Guard,
  fan: { top: (side: number): number => -16.9 + 1.7 * side ** 2, bottom: (side: number): number => -13.6 - 1.4 * side ** 2, half: (): number => 26, thick: 0.0024, ridge: 0.0052, keel: 1, across: 8, along: 8, middle: 92, lift: 0.003 } satisfies Guard,
  edge: 0.0021,
  spine: { from: 0.06, to: 0.94, pieces: 9 },
  rivet: { radius: 0.0028, tall: 0.0019, turn: 74 },
  strap: { along: -14.6, tip: 0, wide: 0.0104, thick: 0.0018 },
  tip: { from: 0.8, to: 0.985, lift: 0.0008 },
} as const;

export function bastionBoots(leg: BareLeg): Pair {
  const { plan, lames, cap, shin, calf, cuff, knee, fan, edge, spine, rivet, strap, tip } = BASTION;
  const over: Over = overLeg(leg, plan.toe);
  const joint: Spot = spotOver(over, { along: -15.2, turn: 0 }, 0);
  const atKnee = (part: ClothPart): Fitted => ({ part, hold: joint.at });
  return {
    Mage_Shoe_Bastion: [
      onFoot(clothOf('leather', bootOf(over, plan))),
      onFoot(clothOf('leather', soleOf(plan))),
      onFoot(strapped(over, strap)),
    ],
    Mage_Shoe_Bastion_Steel: [
      onFoot(clothOf('steel', shellOn(over, { from: capLine(cap.from, cap.bend), lift: cap.lift, rows: cap.rows }))),
      ...lamesOf(lames).map((lame: PlatePlan): Fitted => onFoot(clothOf('steel', plateOn(over, lame)))),
      ...[calf, shin, cuff].map((guard: Guard): Fitted => onFoot(plated(over, 'steel', guard))),
      ...[knee, fan].map((guard: Guard): Fitted => atKnee(plated(over, 'steel', guard))),
      onHeel(clothOf('steel', heelOf(plan))),
    ],
    Mage_Shoe_Bastion_Gold: [
      ...[shin, cuff].map((guard: Guard): Fitted => onFoot(edged(over, 'brass', guard, edge))),
      onFoot(spined(over, 'brass', shin, edge, spine)),
      atKnee(spined(over, 'brass', knee, edge, spine)),
      ...[knee, fan].map((guard: Guard): Fitted => atKnee(edged(over, 'brass', guard, edge))),
      ...lames.ends.slice(1).flatMap((end: number): readonly Fitted[] => [-1, 1].map((side: number): Fitted => onFoot(stud('brass', spotOver(over, { along: end - 0.55, turn: side * rivet.turn }, lames.thick[1] * 0.8), rivet.radius, rivet.tall)))),
      onHeel(clothOf('brass', heelBand(plan, tip))),
    ],
  };
}
