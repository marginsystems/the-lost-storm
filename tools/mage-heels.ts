import { Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { radians } from './mage-cloth-shape.ts';
import { eased, FOOT, footCloth, footPoint, lastOf, middleOf, sectionAt, turnAt, type FootSection, type Last, type ToePlan } from './mage-foot.ts';
import { mix, need, sheet, slab, steps, type Cloth, type Grid, type Place } from './mage-tailor.ts';

export const UNDER_SHOE: number = 0.0009;

export interface HeelRow {
  readonly high: number;
  readonly front: number;
  readonly back: number;
  readonly half: number;
}

export interface ShoePlan {
  readonly toe: ToePlan;
  readonly topline: readonly number[];
  readonly heel: readonly HeelRow[];
  readonly breast: number;
}

export const SHOE = {
  lift: 0.0019,
  base: 0.0002,
  rows: 16,
  columns: 32,
  sole: { from: 7.6, rows: 20, thick: 0.0029, wide: [0.6, 0.64, 0.75, 0.87, 0.94, 0.97, 0.97, 0.97, 0.97, 0.97, 0.97, 0.98, 1], out: 0.0004, close: 0.003, up: 0.0022, under: 0.97 },
  heel: { rows: 12, columns: 18, round: 2.2 },
  inside: { under: 1.1, most: 14.2 },
  over: { rows: 80 },
} as const;

export function toplineAt(topline: readonly number[], turn: number): number {
  return eased(topline, (Math.abs(turn) / 180) * (topline.length - 1), (along: number): number => along);
}

export function upperOf(plan: ShoePlan, lift: number = SHOE.lift): Cloth {
  const last: Last = lastOf(plan.toe, lift);
  const inside: Last = lastOf(plan.toe, SHOE.base);
  const stripAt = (turn: number): readonly Vector3[] => {
    const top: number = toplineAt(plan.topline, turn);
    return [footPoint(inside, top, turn), ...steps(SHOE.rows).map((share: number): Vector3 => footPoint(last, mix(top, last.length - 1, share), turn))];
  };
  const strips: readonly (readonly Vector3[])[] = steps(SHOE.columns).map((_: number, column: number): readonly Vector3[] => stripAt(turnAt(column % SHOE.columns, SHOE.columns)));
  return { grid: steps(SHOE.rows + 1).map((_: number, row: number): readonly Vector3[] => strips.map((strip: readonly Vector3[]): Vector3 => need(strip[row], 'row'))), facing: 1 };
}

function treadOf({ toe }: Pick<ShoePlan, 'toe'>, z: number, y: number): number {
  const ahead: number = Math.max(0, (z - FOOT.toe.start) / (toe.long + SHOE.lift));
  return ahead === 0 ? y : toe.low - SHOE.lift + toe.spring * ahead ** 2;
}

export function soleOf(plan: Pick<ShoePlan, 'toe'>, { thick, out }: { readonly thick: number; readonly out: number } = SHOE.sole): Cloth {
  const last: Last = lastOf(plan.toe, SHOE.lift);
  const { from, rows, wide, close, up, under } = SHOE.sole;
  const spots: readonly (readonly [z: number, y: number, half: number])[] = steps(rows).map((share: number): readonly [number, number, number] => {
    const at: FootSection = sectionAt(last, mix(from, last.length - 1, share));
    return [at.back[0], treadOf(plan, at.back[0], at.back[1]), at.half * eased(wide, share * (wide.length - 1), (value: number): number => value) + out * Math.min(1, at.half / close)];
  });
  const grid: Grid = spots.map(([z, y, half]: readonly [number, number, number], row: number): readonly Vector3[] => {
    const [before, after] = [need(spots[Math.max(0, row - 1)], 'sole'), need(spots[Math.min(rows, row + 1)], 'sole')];
    const run: number = Math.max(1e-9, Math.hypot(after[0] - before[0], after[1] - before[1]));
    const [tz, ty] = [-(after[1] - before[1]) / run, (after[0] - before[0]) / run];
    return ([[-1, up], [-1, 0], [-under, -thick], [0, -thick], [under, -thick], [1, 0], [1, up]] as const).map(([side, lift]: readonly [number, number]): Vector3 => new Vector3(middleOf(z) + side * half, y + ty * lift, z + tz * lift));
  });
  return { grid, facing: 1 };
}

export type HeelPlan = Pick<ShoePlan, 'heel' | 'breast'>;

function heelRing({ heel, breast }: HeelPlan, share: number, lift: number, closed: number): readonly Vector3[] {
  const { columns, round } = SHOE.heel;
  const at = (read: (row: HeelRow) => number): number => eased(heel, share * (heel.length - 1), read);
  const [high, front, back, half] = [at((row: HeelRow): number => row.high), at((row: HeelRow): number => row.front) + lift, at((row: HeelRow): number => row.back) - lift, at((row: HeelRow): number => row.half) + lift];
  const [middle, reach] = [(front + back) / 2, (front - back) / 2];
  return steps(columns).map((turn: number): Vector3 => {
    const [side, ahead] = [Math.sin(radians(turn * 360)), Math.cos(radians(turn * 360))];
    const power: number = ahead > 0 ? breast : round;
    const far: number = closed * (Math.abs(side / half) ** power + Math.abs(ahead / reach) ** power) ** (-1 / power);
    const z: number = middle + far * ahead;
    return new Vector3(middleOf(z) + far * side, high, z);
  });
}

export function heelOf(plan: HeelPlan): Cloth {
  return { grid: [...steps(SHOE.heel.rows).map((share: number): readonly Vector3[] => heelRing(plan, share, 0, 1)), heelRing(plan, 1, 0, 0)], facing: 1 };
}

export interface HeelBandPlan {
  readonly from: number;
  readonly to: number;
  readonly lift: number;
}

export function heelBand(plan: HeelPlan, { from, to, lift }: HeelBandPlan): Cloth {
  const rows: readonly (readonly [number, number])[] = [[from, 0], [from, lift], [(from + to) / 2, lift], [to, lift], [to, 0]];
  return { grid: rows.map(([share, out]: readonly [number, number]): readonly Vector3[] => heelRing(plan, share, out, 1)), facing: 1 };
}

export interface Fitted {
  readonly part: ClothPart;
  readonly hold: 'foot' | 'heel' | Vector3;
}

export type Pair = Readonly<Record<string, readonly Fitted[]>>;

export function onFoot(part: ClothPart): Fitted {
  return { part, hold: 'foot' };
}

export function onHeel(part: ClothPart): Fitted {
  return { part, hold: 'heel' };
}

export function shoeOf(plan: ShoePlan, material: string): readonly Fitted[] {
  return [onFoot(sheet(material, upperOf(plan), 1)), onFoot(sheet(material, soleOf(plan), 1)), onHeel(sheet(material, heelOf(plan), 1))];
}

export function skinTop(plan: ShoePlan, turn: number): number {
  return Math.min(SHOE.inside.most, toplineAt(plan.topline, turn) + SHOE.inside.under);
}

export interface FootPlace {
  readonly along: number;
  readonly turn: number;
}

export interface FootSurface {
  readonly cloth: Cloth;
  readonly place: (at: FootPlace) => Place;
}

export function overFoot(plan: ShoePlan, lift: number, seam: number = -180): FootSurface {
  const last: Last = lastOf(plan.toe, lift);
  const { rows } = SHOE.over;
  const cloth: Cloth = footCloth(last, (): readonly number[] => steps(rows).map((share: number): number => share * (last.length - 1)), seam);
  const columns: number = need(cloth.grid[0], 'row').length - 1;
  return { cloth, place: ({ along, turn }: FootPlace): Place => ({ row: (along / (last.length - 1)) * rows, column: ((turn - seam) / 360) * columns }) };
}

export interface StrapPlan {
  readonly at: (u: number, v: number) => FootPlace;
  readonly thick: number;
  readonly over: number;
  readonly across: number;
  readonly along: number;
  readonly seam?: number;
}

export function strapOf(plan: ShoePlan, { at, thick, over, across, along, seam }: StrapPlan): Cloth {
  const { cloth, place } = overFoot(plan, over, seam);
  return slab(cloth, (u: number, v: number): Place => place(at(u, v)), { across, along, lift: thick });
}
