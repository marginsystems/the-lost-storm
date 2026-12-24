import { Vector3 } from 'three';
import { radians, type ClothPart } from './mage-cloth-shape.ts';
import { legOn, legPoint, RUN, type BareLeg, type RunPlan } from './mage-leg-run.ts';
import { NET, type LegSide } from './mage-net-shape.ts';
import { mirrored, sheet, steps, type Grid } from './mage-tailor.ts';
import type { Stretch } from './mage-thinned.ts';

export const FOOTLESS = {
  floor: 0.226,
  band: { high: 0.0125, close: 0.0004, lift: 0.0005 },
} as const;

export const HELD_EDGE: Stretch = { low: FOOTLESS.floor - RUN.step, high: FOOTLESS.floor + FOOTLESS.band.high + RUN.step };

export const UNDER_GREAVES = {
  top: 0.6038,
  fold: 0.0018,
  lift: 0.0027,
  inside: -0.0006,
  weave: 5.4,
} as const;

export function greaveLift(height: number): number {
  const { top, fold, lift, inside } = UNDER_GREAVES;
  return height > top - fold / 2 ? inside : lift;
}

export function footless(plan: RunPlan): RunPlan {
  return { ...plan, floor: FOOTLESS.floor };
}

export function ankleBand(skin: BareLeg, side: LegSide, held: Pick<RunPlan, 'last' | 'lift'>, material: string): ClothPart {
  const { floor, band } = FOOTLESS;
  const leg: BareLeg = legOn(skin, 'left');
  const { high, close, lift: out } = band;
  const rows: readonly (readonly [number, number])[] = [[floor + high, -close], [floor + high, out], [floor + high / 2, out * 1.25], [floor, out], [floor, -close]];
  const grid: Grid = rows.map(([height, over]: readonly [number, number]): readonly Vector3[] => steps(RUN.sides).map((share: number): Vector3 => {
    const turn: number = share * 360 - 180;
    return legPoint(leg, turn, height, held).addScaledVector(new Vector3(Math.sin(radians(turn)), 0, Math.cos(radians(turn))), over);
  }));
  const whole: ClothPart = sheet(material, { grid, facing: 1 }, NET.meshesAround);
  return side === 'left' ? whole : mirrored(whole);
}

export function greaveHose(shoe: Pick<RunPlan, 'last' | 'end'>, material: string): RunPlan {
  const { top, fold, weave } = UNDER_GREAVES;
  return { ...shoe, top, fold, lift: greaveLift, around: 1, along: weave, material };
}
