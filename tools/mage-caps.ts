import { Matrix4, Shape, Vector3 } from 'three';
import type { Soup } from './mage-cloth-shape.ts';
import { outermost, radians, smooth, within } from './mage-cloth-shape.ts';
import { emblem, frill, heart, piping } from './mage-notions.ts';
import { lined, mix, need, sheet, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import { cloth, onHead, UNIFORM, type Stitched } from './mage-uniforms.ts';

const HEAD = {
  low: new Vector3(-0.16, 1.36, -0.16),
  high: new Vector3(0.16, 1.56, 0.12),
  reach: 0.2,
} as const;

type Profile = readonly (readonly [number, number])[];

interface Turning {
  readonly place: Matrix4;
  readonly wide: number;
  readonly deep: number;
  readonly columns: number;
  readonly profile: Profile;
  readonly from?: number;
  readonly to?: number;
  readonly rise?: (angle: number, row: number) => number;
}

export function turned({ place, wide, deep, columns, profile, from = -180, to = 180, rise = (): number => 0 }: Turning): Cloth {
  return {
    grid: profile.map(([out, height]: readonly [number, number], row: number): readonly Vector3[] => steps(columns).map((share: number): Vector3 => {
      const angle: number = to - from === 360 && share === 1 ? from : mix(from, to, share);
      return new Vector3(Math.sin(radians(angle)) * wide * out, height + rise(angle, row), Math.cos(radians(angle)) * deep * out).applyMatrix4(place);
    })),
    facing: 1,
  };
}

export function seated(at: Vector3, lean: number, tilt: number): Matrix4 {
  return new Matrix4().makeTranslation(at.x, at.y, at.z).multiply(new Matrix4().makeRotationZ(radians(tilt))).multiply(new Matrix4().makeRotationX(radians(lean)));
}

function frontOf(place: Matrix4, out: number, height: number, angle: number = 0): Spot {
  const way: Vector3 = new Vector3(Math.sin(radians(angle)), 0, Math.cos(radians(angle)));
  return { at: way.clone().multiplyScalar(out).setY(height).applyMatrix4(place), normal: way.transformDirection(place) };
}

function upOf(place: Matrix4): Vector3 {
  return new Vector3(0, 1, 0).transformDirection(place);
}

const BAND = { from: new Vector3(0, 1.4, -0.016), lean: 10, half: 66, along: 40, wide: 0.02, lift: 0.0035, stand: 0.019, frill: 0.013, waves: 13, swing: 0.0036 } as const;

export function maidBand(hair: Soup): readonly Stitched[] {
  const near: Soup = within(hair, HEAD.low, HEAD.high);
  const over: Vector3 = new Vector3(0, -Math.sin(radians(BAND.lean)), Math.cos(radians(BAND.lean)));
  const ways: readonly Vector3[] = steps(BAND.along).map((share: number): Vector3 => {
    const turn: number = radians(mix(-BAND.half, BAND.half, share));
    return new Vector3(Math.sin(turn), Math.cos(turn) * Math.cos(radians(BAND.lean)), Math.cos(turn) * Math.sin(radians(BAND.lean)));
  });
  const far: readonly number[] = ways.map((way: Vector3): number => Math.max(...[-1, -0.5, 0, 0.5, 1].map((side: number): number => outermost(near, BAND.from.clone().addScaledVector(over, (side * BAND.wide) / 2), way, HEAD.reach))));
  const even: readonly number[] = far.map((_: number, index: number): number => {
    const around: readonly number[] = far.slice(Math.max(0, index - 3), index + 4);
    return around.reduce((sum: number, value: number): number => sum + value, 0) / around.length;
  });
  const line = (side: number, lift: number): readonly Spot[] => ways.map((way: Vector3, index: number): Spot => ({ at: BAND.from.clone().addScaledVector(over, side * BAND.wide).addScaledVector(way, need(even[index], 'hair') + lift), normal: way }));
  const grid: Grid = [[-0.5, -0.003], [-0.5, BAND.lift], [0, BAND.lift + 0.0012], [0.5, BAND.lift], [0.5, -0.003]].map(([side, lift]: readonly number[]): readonly Vector3[] => line(side ?? 0, lift ?? 0).map((spot: Spot): Vector3 => spot.at));
  const plan = { width: BAND.frill, waves: BAND.waves, swing: BAND.swing, lift: BAND.lift, stand: BAND.stand, rows: 3, taper: 0.24 } as const;
  return [
    onHead(cloth({ grid, facing: 1 })),
    onHead(lined(cloth(frill(line(0.25, 0), -1, plan)))),
    onHead(lined(cloth(frill(line(-0.25, 0), 1, { ...plan, stand: BAND.stand * 0.8 })))),
  ];
}

const NURSE = { at: new Vector3(0, 1.498, -0.012), lean: -7, wide: 0.06, deep: 0.05, columns: 40, brim: 1.2, rise: 0.008, low: 0.034 } as const;

export function nurseCap(): { readonly white: readonly Stitched[]; readonly rose: readonly Stitched[] } {
  const { wide, deep, columns, brim, rise, low } = NURSE;
  const place: Matrix4 = seated(NURSE.at, NURSE.lean, 0);
  const lifted = (angle: number): number => rise * (smooth(12, 62, Math.abs(angle)) - 2.4 * smooth(66, 112, Math.abs(angle)));
  const fold = (rows: Profile): Cloth => turned({ place, wide, deep, columns, profile: rows, from: -112, to: 112, rise: (angle: number, row: number): number => (rows[row]?.[1] ?? 0) > low / 2 ? lifted(angle) : 0 });
  return {
    white: [
      onHead(cloth(turned({ place, wide, deep, columns, profile: [[0, 0.0415], [0.55, 0.0425], [0.93, 0.039], [1.07, 0.03], [1.02, 0], [0.98, -0.012]] }))),
      onHead(cloth(fold([[brim - 0.07, low - 0.004], [brim - 0.03, low + 0.001], [brim, low], [brim - 0.05, 0.012], [brim - 0.09, -0.003], [brim - 0.15, -0.008]]))),
    ],
    rose: [
      onHead(cloth(fold([[brim - 0.01, low - 0.0035], [brim + 0.018, low - 0.0042], [brim + 0.012, low - 0.0085], [brim - 0.02, low - 0.009]]))),
      onHead(emblem('cloth', heart(), frontOf(place, deep * (brim - 0.02), 0.0125), { size: 0.02, deep: 0.003, up: upOf(place) })),
    ],
  };
}

export function wings(): Shape {
  const shape: Shape = new Shape();
  shape.moveTo(0, -0.12);
  for (const [x, y, a, b] of [[0.16, -0.16, 0.2, -0.06], [0.42, -0.12, 0.44, -0.01], [0.68, -0.05, 0.7, 0.05], [0.95, 0.06, 1, 0.17]] as const) shape.quadraticCurveTo(x, y, a, b);
  shape.quadraticCurveTo(0.6, 0.2, 0.17, 0.11);
  shape.quadraticCurveTo(0, 0.24, -0.17, 0.11);
  shape.quadraticCurveTo(-0.6, 0.2, -1, 0.17);
  for (const [x, y, a, b] of [[-0.95, 0.06, -0.7, 0.05], [-0.68, -0.05, -0.44, -0.01], [-0.42, -0.12, -0.2, -0.06], [-0.16, -0.16, 0, -0.12]] as const) shape.quadraticCurveTo(x, y, a, b);
  return shape;
}

const PILLBOX = { at: new Vector3(-0.022, 1.5, 0.014), lean: 14, tilt: 13, wide: 0.06, deep: 0.062, columns: 40 } as const;

export function pillbox(): { readonly blue: readonly Stitched[]; readonly white: readonly Stitched[]; readonly brass: readonly Stitched[] } {
  const { wide, deep, columns } = PILLBOX;
  const place: Matrix4 = seated(PILLBOX.at, PILLBOX.lean, PILLBOX.tilt);
  return {
    blue: [onHead(cloth(turned({ place, wide, deep, columns, profile: [[0, 0.0385], [0.5, 0.0385], [0.9, 0.0365], [1, 0.03], [1.02, 0.014], [1.01, -0.004], [0.97, -0.014]] })))],
    white: [onHead(cloth(turned({ place, wide, deep, columns, profile: [[1.0, 0.0035], [1.045, 0.0028], [1.045, -0.0028], [1.0, -0.0035]] })))],
    brass: [onHead(emblem('brass', wings(), frontOf(place, deep * 1.02, 0.0165), { size: 0.024, deep: 0.0028, up: upOf(place) }))],
  };
}

export function anchor(): readonly Shape[] {
  const shank: Shape = new Shape();
  shank.moveTo(-0.055, -0.42);
  for (const [x, y] of [[0.055, -0.42], [0.055, 0.2], [0.26, 0.2], [0.26, 0.29], [0.055, 0.29], [0.055, 0.36], [-0.055, 0.36], [-0.055, 0.29], [-0.26, 0.29], [-0.26, 0.2], [-0.055, 0.2]] as const) shank.lineTo(x, y);
  const arms: Shape = new Shape();
  arms.moveTo(-0.5, -0.06);
  arms.quadraticCurveTo(-0.42, -0.52, 0, -0.56);
  arms.quadraticCurveTo(0.42, -0.52, 0.5, -0.06);
  arms.lineTo(0.31, -0.2);
  arms.quadraticCurveTo(0.24, -0.38, 0, -0.41);
  arms.quadraticCurveTo(-0.24, -0.38, -0.31, -0.2);
  const ring: Shape = new Shape();
  ring.absarc(0, 0.47, 0.13, 0, Math.PI * 2, false);
  const eye: Shape = new Shape();
  eye.absarc(0, 0.47, 0.06, 0, Math.PI * 2, true);
  ring.holes.push(eye);
  return [shank, arms, ring];
}

const PEAKED = { at: new Vector3(0, 1.453, -0.018), lean: -9, wide: 0.099, deep: 0.104, columns: 48, visor: { half: 66, long: 0.05, drop: 0.62, rows: 5 }, badge: 0.021 } as const;

export function peakedCap(): { readonly white: readonly Stitched[]; readonly navy: readonly Stitched[]; readonly patent: readonly Stitched[]; readonly brass: readonly Stitched[] } {
  const { wide, deep, columns, visor, badge } = PEAKED;
  const place: Matrix4 = seated(PEAKED.at, PEAKED.lean, 0);
  const arc: readonly number[] = steps(24).map((share: number): number => mix(-visor.half, visor.half, share));
  const brow: Grid = steps(visor.rows).map((out: number): readonly Vector3[] => arc.map((angle: number): Vector3 => {
    const long: number = visor.long * Math.cos(radians((angle / visor.half) * 90)) ** 0.55 * out;
    return new Vector3(Math.sin(radians(angle)) * (wide + long * 0.86), 0.004 - long * visor.drop * (1 + 0.35 * out), Math.cos(radians(angle)) * (deep + long)).applyMatrix4(place);
  }));
  const cord: readonly Vector3[] = arc.map((angle: number): Vector3 => new Vector3(Math.sin(radians(angle)) * wide * 1.035, 0.0065, Math.cos(radians(angle)) * deep * 1.035).applyMatrix4(place));
  const crest: Spot = frontOf(place, deep * 1.2, 0.05);
  const leaning: Spot = { at: crest.at, normal: crest.normal.clone().addScaledVector(upOf(place), -0.42).normalize() };
  const knobs: readonly Spot[] = [-visor.half, visor.half].map((angle: number): Spot => frontOf(place, wide * 1.03, 0.0065, angle));
  return {
    white: [onHead(cloth(turned({ place, wide, deep, columns, profile: [[0, 0.083], [0.5, 0.085], [1, 0.083], [1.2, 0.078], [1.27, 0.072], [1.24, 0.064], [1.03, 0.028], [1.0, 0.024]] })))],
    navy: [onHead(cloth(turned({ place, wide, deep, columns, profile: [[1.0, 0.0275], [1.022, 0.0265], [1.024, 0.012], [1.018, -0.003], [0.99, -0.012]] })))],
    patent: [onHead(sheet('patent', { grid: brow, facing: 1 }, UNIFORM.weave))],
    brass: [
      onHead(piping('brass', cord, 0.0026)),
      ...anchor().map((shape: Shape): Stitched => onHead(emblem('brass', shape, leaning, { size: badge * 1.35, deep: 0.003, up: upOf(place) }))),
      ...knobs.map((spot: Spot): Stitched => onHead(emblem('brass', disc(), spot, { size: 0.0052, deep: 0.003, up: upOf(place) }))),
    ],
  };
}

export function disc(): Shape {
  const shape: Shape = new Shape();
  shape.absarc(0, 0, 1, 0, Math.PI * 2, false);
  return shape;
}

