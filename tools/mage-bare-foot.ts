import { CatmullRomCurve3, Vector3 } from 'three';
import type { ClothPart } from './mage-cloth-shape.ts';
import { radians } from './mage-cloth-shape.ts';
import { lastOf, middleOf, type ToePlan } from './mage-foot.ts';
import { bareLeg, type BareLeg } from './mage-leg-run.ts';
import type { LegSide } from './mage-net-shape.ts';
import { mirrored, mix, sewn, sheet, steps, type Cloth, type Grid } from './mage-tailor.ts';

interface Toe {
  readonly across: number;
  readonly long: number;
  readonly half: number;
  readonly high: number;
}

export const BARE_TOES: ToePlan = { long: 0.0165, half: 0.0214, high: 0.0252, low: 0.0066, spring: 0.0008, taper: 0.42, blunt: 0.72 };

const FOOT = { end: 20 } as const;

export const TOES = {
  each: [
    { across: -0.0139, long: 0.1096, half: 0.0067, high: 0.0062 },
    { across: -0.0034, long: 0.1098, half: 0.0044, high: 0.005 },
    { across: 0.0044, long: 0.1062, half: 0.004, high: 0.0047 },
    { across: 0.0113, long: 0.1008, half: 0.0037, high: 0.0044 },
    { across: 0.0173, long: 0.0938, half: 0.0034, high: 0.004 },
  ],
  from: 0.069,
  floor: 0.0068,
  knuckle: { at: 0.42, high: 0.0062 },
  root: 0.0212,
  fan: 0.9,
  rows: 12,
  columns: 14,
  round: 0.72,
  square: 2.3,
  pad: { by: 0.09, at: 0.74, wide: 0.2 },
  neck: { by: 0.1, at: 0.34, wide: 0.2 },
  nail: { from: 0.72, to: 0.965, half: 52, lift: 0.00062, edge: 0.0001, rows: 6, columns: 6 },
} as const satisfies { readonly each: readonly Toe[] } & Readonly<Record<string, unknown>>;

function toeLine({ across, long, high }: Toe): CatmullRomCurve3 {
  const { from, floor, knuckle, root, fan } = TOES;
  const at = (share: number, y: number): Vector3 => {
    const z: number = mix(from, long - high, share);
    return new Vector3(middleOf(z) + across * mix(fan, 1, share), y, z);
  };
  return new CatmullRomCurve3([at(0, root), at(knuckle.at, floor + high + knuckle.high), at(0.8, floor + high + 0.0009), at(1, floor + high * 0.94)], false, 'centripetal');
}

function toePoint(toe: Toe, line: CatmullRomCurve3, share: number, turn: number, lift: number = 0): Vector3 {
  const { round, square, pad, neck } = TOES;
  const beyond: number = Math.max(0, (share - round) / (1 - round));
  const near = ({ by, at, wide }: { readonly by: number; readonly at: number; readonly wide: number }): number => by * Math.exp(-(((share - at) / wide) ** 2));
  const full: number = Math.sqrt(Math.max(0, 1 - beyond ** 2)) * (1 + near(pad) - near(neck));
  const middle: Vector3 = line.getPoint(Math.min(1, share / round));
  const onward: Vector3 = line.getTangent(Math.min(1, share / round));
  const [side, up] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)];
  const over: Vector3 = up.addScaledVector(onward, -onward.y).normalize();
  const [out, high] = [Math.sin(radians(turn)), Math.cos(radians(turn))];
  const far: number = (Math.abs(out) ** square + Math.abs(high) ** square) ** (-1 / square);
  return middle.addScaledVector(onward, beyond * toe.high).addScaledVector(side, far * out * (toe.half * full + lift)).addScaledVector(over, far * high * (toe.high * full + lift));
}

function toeCloth(toe: Toe): Cloth {
  const line: CatmullRomCurve3 = toeLine(toe);
  const { rows, columns, round } = TOES;
  const shares: readonly number[] = steps(rows).map((row: number): number => (row < 0.5 ? row * 2 * round : mix(round, 1, Math.sin((row - 0.5) * Math.PI))));
  return { grid: shares.map((share: number): readonly Vector3[] => steps(columns).map((column: number): Vector3 => toePoint(toe, line, share, -180 + column * 360))), facing: 1 };
}

function nailCloth(toe: Toe): Cloth {
  const { from, to, half, lift, edge: rim, rows, columns } = TOES.nail;
  const line: CatmullRomCurve3 = toeLine(toe);
  const grid: Grid = steps(rows).map((down: number): readonly Vector3[] => steps(columns).map((across: number): Vector3 => {
    const side: number = across * 2 - 1;
    const curve: number = 0.16 * side ** 2 * (down > 0.5 ? -1 : 1);
    const edge: boolean = down === 0 || down === 1 || Math.abs(side) === 1;
    return toePoint(toe, line, mix(from, to, Math.min(1, Math.max(0, down + curve))), side * half, edge ? -rim : lift);
  }));
  return { grid, facing: 1 };
}

function sided(part: ClothPart, side: LegSide): ClothPart {
  return side === 'left' ? part : mirrored(part);
}

export function bareFoot(skin: BareLeg, side: LegSide, material: string, normalAt: (at: Vector3) => Vector3): ClothPart {
  const leg: ClothPart = bareLeg(skin, side, { last: lastOf(BARE_TOES), end: (): number => FOOT.end }, material, normalAt);
  return sewn(material, [leg, ...TOES.each.map((toe: Toe): ClothPart => sided(sheet(material, toeCloth(toe), 1), side))]);
}

export function paintedNails(material: string): ClothPart {
  return sewn(material, TOES.each.map((toe: Toe): ClothPart => sheet(material, nailCloth(toe), 1)));
}
