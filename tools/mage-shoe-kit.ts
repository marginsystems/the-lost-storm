import { Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { smooth } from './mage-cloth-shape.ts';
import { eased, FOOT, footPoint, lastOf, middleOf, sectionAt, turnAt, type Last, type ToePlan } from './mage-foot.ts';
import { SHOE, toplineAt, type FootPlace, type ShoePlan } from './mage-heels.ts';
import { footRows, legPoint, RUN, sharedRows, type BareLeg } from './mage-leg-run.ts';
import { piping } from './mage-notions.ts';
import { mix, need, raised, sheet, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';

export const KIT = {
  step: 0.02,
  shaft: 0.0042,
  tip: 20,
  probe: { along: 0.12, turn: 1.6 },
  base: -0.0004,
  rim: { deep: 1.1, inside: 0.0032, edge: 0.0013 },
  ribbon: { edge: 0.72 },
  cord: { sunk: 0.55, sides: 5 },
} as const;

const WEAVES: Readonly<Record<string, number>> = { leather: 16, suede: 11, satin: 9, cloth: 9 };

export type Over = (along: number, turn: number, lift: number) => Vector3;

export function alongAt(height: number): number {
  return (RUN.ankle - height) / KIT.step;
}

export function heightAt(along: number): number {
  return RUN.ankle - along * KIT.step;
}

export function overLeg(leg: BareLeg, toe: ToePlan, { shaft = KIT.shaft, foot = SHOE.lift }: { readonly shaft?: number; readonly foot?: number } = {}): Over {
  const lasts: Map<number, Last> = new Map<number, Last>();
  const lastAt = (lift: number): Last => {
    const known: Last = lasts.get(lift) ?? lastOf(toe, foot + lift);
    lasts.set(lift, known);
    return known;
  };
  return (along: number, turn: number, lift: number): Vector3 => (along >= 0 ? footPoint(lastAt(lift), along, turn) : legPoint(leg, turn, heightAt(along), { last: lastAt(lift), lift: shaft + lift }));
}

export function spotOver(over: Over, { along, turn }: FootPlace, lift: number): Spot {
  const { along: down, turn: round } = KIT.probe;
  const onward: Vector3 = over(Math.min(KIT.tip, along + down), turn, lift).sub(over(along - down, turn, lift));
  const around: Vector3 = over(along, turn + round, lift).sub(over(along, turn - round, lift));
  return { at: over(along, turn, lift), normal: onward.cross(around).normalize() };
}

export interface BootPlan extends ShoePlan {
  readonly flare?: (along: number, turn: number) => number;
  readonly deep?: number;
}

export function shoeRows(top: number): readonly number[] {
  const shaft: readonly number[] = top < 0 ? sharedRows(heightAt(top), RUN.ankle).slice(0, -1).map(alongAt) : [];
  return [...shaft, ...footRows(KIT.tip).slice(Math.max(0, Math.floor(top / RUN.foot)))];
}

function gridOf(stripAt: (turn: number) => readonly Vector3[], rows: number): Cloth {
  const strips: readonly (readonly Vector3[])[] = steps(RUN.sides).map((_: number, column: number): readonly Vector3[] => stripAt(turnAt(column % RUN.sides, RUN.sides)));
  return { grid: Array.from({ length: rows }, (_: unknown, row: number): readonly Vector3[] => strips.map((strip: readonly Vector3[]): Vector3 => need(strip[row], 'row'))), facing: 1 };
}

export function bootOf(over: Over, { topline, flare, deep = KIT.rim.deep }: BootPlan): Cloth {
  const { inside, edge } = KIT.rim;
  const rows: readonly number[] = shoeRows(Math.min(...topline));
  const out = (along: number, turn: number): number => flare?.(along, turn) ?? 0;
  const stripAt = (turn: number): readonly Vector3[] => {
    const top: number = toplineAt(topline, turn);
    const hollow: number = Math.min(inside, (top < 0 ? KIT.shaft : SHOE.lift) + SHOE.base * 2);
    return [
      over(top + deep, turn, -hollow),
      over(top, turn, out(top, turn) - edge),
      ...rows.map((row: number): Vector3 => {
        const along: number = Math.max(top, row);
        return over(along, turn, out(along, turn));
      }),
    ];
  };
  return gridOf(stripAt, rows.length + 2);
}

export type Raise = number | ((place: FootPlace) => number);

function raisedAt(lift: Raise, place: FootPlace): number {
  return typeof lift === 'number' ? lift : lift(place);
}

export interface PlatePlan {
  readonly at: (u: number, v: number) => FootPlace;
  readonly across: number;
  readonly along: number;
  readonly thick: number | ((u: number, v: number) => number);
  readonly lift?: Raise;
}

export function plateOn(over: Over, { at, across, along, thick, lift = 0 }: PlatePlan): Cloth {
  const us: readonly number[] = [0, ...steps(across), 1];
  const vs: readonly number[] = [0, ...steps(along), 1];
  const grid: Grid = vs.map((v: number, row: number): readonly Vector3[] => us.map((u: number, column: number): Vector3 => {
    const wall: boolean = row === 0 || row === vs.length - 1 || column === 0 || column === us.length - 1;
    return raised(spotOver(over, at(u, v), raisedAt(lift, at(u, v))), wall ? KIT.base : typeof thick === 'number' ? thick : thick(u, v));
  }));
  return { grid, facing: 1 };
}

export interface RibbonPlan {
  readonly path: (share: number) => FootPlace;
  readonly wide: number | ((share: number) => number);
  readonly thick: number;
  readonly pieces: number;
  readonly lift?: Raise;
}

export function ribbonOn(over: Over, { path, wide, thick, pieces, lift = 0 }: RibbonPlan): Cloth {
  const spots: readonly Spot[] = steps(pieces).map((share: number): Spot => spotOver(over, path(share), raisedAt(lift, path(share))));
  const looped: boolean = need(spots[0], 'spot').at.distanceTo(need(spots.at(-1), 'spot').at) < SHOE.base;
  const nearby = (index: number): Vector3 => need(spots[looped ? (index + pieces) % pieces : Math.min(pieces, Math.max(0, index))], 'spot').at;
  const grid: Grid = spots.map((spot: Spot, row: number): readonly Vector3[] => {
    const onward: Vector3 = nearby(row + 1).clone().sub(nearby(row - 1));
    const across: Vector3 = spot.normal.clone().cross(onward).normalize();
    const half: number = (typeof wide === 'number' ? wide : wide(row / pieces)) / 2;
    return ([[-1, KIT.base], [-1, thick * KIT.ribbon.edge], [0, thick], [1, thick * KIT.ribbon.edge], [1, KIT.base]] as const).map(([side, high]: readonly [number, number]): Vector3 => raised(spot, high).addScaledVector(across, side * half));
  });
  return { grid, facing: 1 };
}

export function cordOn(over: Over, material: string, path: readonly FootPlace[], radius: number, { lift = 0, closed = false }: { readonly lift?: Raise; readonly closed?: boolean } = {}): ClothPart {
  return piping(material, path.map((place: FootPlace): Vector3 => raised(spotOver(over, place, raisedAt(lift, place)), radius * KIT.cord.sunk)), radius, closed, KIT.cord.sides);
}

export function ringAt(along: number | ((turn: number) => number), seam: number = 180): (share: number) => FootPlace {
  return (share: number): FootPlace => {
    const turn: number = seam - 360 + share * 360;
    return { along: typeof along === 'number' ? along : along(turn), turn };
  };
}

export function between(from: FootPlace, to: FootPlace, bend: (share: number) => number = (): number => 0): (share: number) => FootPlace {
  return (share: number): FootPlace => ({ along: mix(from.along, to.along, share) + bend(share), turn: mix(from.turn, to.turn, share) });
}

export function clothOf(material: string, cloth: Cloth): ClothPart {
  return sheet(material, cloth, WEAVES[material] ?? 1);
}

export interface FootbedPlan {
  readonly outline: ToePlan;
  readonly from: number;
  readonly rows: number;
  readonly arch: number;
  readonly ball: number;
  readonly rim: number;
}

export const FOOTBED = {
  wide: [0.66, 0.72, 0.82, 0.9, 0.95, 0.97, 0.98, 1, 1.03, 1.05, 1.06, 1.05, 1.04, 1.03, 1.02],
  inwards: { from: 0.074, to: 0.112, by: -0.0026 },
  under: 0.0005,
  ball: { from: 0.03, to: 0.066 },
} as const;

export function footbedOf({ outline, from, rows, arch, ball, rim }: FootbedPlan): Cloth {
  const last: Last = lastOf(outline, 0);
  const { wide, inwards, under, ball: at } = FOOTBED;
  const spots: readonly (readonly [z: number, y: number, half: number])[] = steps(rows).map((share: number): readonly [number, number, number] => {
    const { back, half } = sectionAt(last, mix(from, KIT.tip, share));
    const ahead: number = Math.max(0, (back[0] - FOOT.toe.start) / outline.long);
    return [back[0], (ahead === 0 ? back[1] : outline.low + outline.spring * ahead ** 2) - under, half * eased(wide, share * (wide.length - 1), (value: number): number => value)];
  });
  const grid: Grid = spots.map(([z, y, half]: readonly [number, number, number], row: number): readonly Vector3[] => {
    const [before, after] = [need(spots[Math.max(0, row - 1)], 'bed'), need(spots[Math.min(rows, row + 1)], 'bed')];
    const run: number = Math.max(1e-9, Math.hypot(after[0] - before[0], after[1] - before[1]));
    const [tz, ty] = [-(after[1] - before[1]) / run, (after[0] - before[0]) / run];
    const thick: number = mix(arch, ball, smooth(at.from, at.to, z));
    const middle: number = middleOf(z) + inwards.by * smooth(inwards.from, inwards.to, z);
    return ([[-1, rim], [-1.01, -thick * 0.4], [-0.96, -thick], [0, -thick], [0.96, -thick], [1.01, -thick * 0.4], [1, rim], [0.9, 0], [0, 0], [-0.9, 0], [-1, rim]] as const).map(([side, lift]: readonly [number, number]): Vector3 => new Vector3(middle + side * half, y + ty * lift, z + tz * lift));
  });
  return { grid, facing: 1 };
}

export interface ShellPlan {
  readonly from: (turn: number) => number;
  readonly lift: number;
  readonly rows: number;
}

export function shellOn(over: Over, { from, lift, rows }: ShellPlan): Cloth {
  return gridOf((turn: number): readonly Vector3[] => {
    const start: number = from(turn);
    return [over(start, turn, KIT.base), ...steps(rows).map((share: number): Vector3 => over(mix(start, KIT.tip, share), turn, lift))];
  }, rows + 2);
}
