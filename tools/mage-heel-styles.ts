import { Shape, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { lastOf, type Last, type ToePlan } from './mage-foot.ts';
import { onFoot, overFoot, shoeOf, skinTop, strapOf, type FootPlace, type FootSurface, type HeelRow, type Pair, type ShoePlan } from './mage-heels.ts';
import { bow, emblem, heart, placedOn, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { mix, sheet, spotOn, type Spot } from './mage-tailor.ts';

export const ALMOND: ToePlan = { long: 0.057, half: 0.0222, high: 0.0318, low: 0.0052, spring: 0.0045, taper: 0.88, blunt: 0.66 };
export const ROUND: ToePlan = { long: 0.047, half: 0.0232, high: 0.0355, low: 0.0052, spring: 0.004, taper: 0.56, blunt: 0.46 };

export const SLIM: readonly HeelRow[] = [
  { high: 0.0665, front: -0.016, back: -0.0492, half: 0.018 },
  { high: 0.058, front: -0.015, back: -0.0489, half: 0.017 },
  { high: 0.05, front: -0.0195, back: -0.0479, half: 0.0138 },
  { high: 0.04, front: -0.0262, back: -0.0466, half: 0.0098 },
  { high: 0.029, front: -0.0312, back: -0.0453, half: 0.0071 },
  { high: 0.017, front: -0.0342, back: -0.0443, half: 0.0055 },
  { high: 0.007, front: -0.0352, back: -0.0438, half: 0.0047 },
  { high: 0.0005, front: -0.0349, back: -0.0438, half: 0.0049 },
];

export const FULL: readonly HeelRow[] = [
  { high: 0.0665, front: -0.014, back: -0.0492, half: 0.0184 },
  { high: 0.058, front: -0.0125, back: -0.049, half: 0.0178 },
  { high: 0.05, front: -0.0158, back: -0.0482, half: 0.016 },
  { high: 0.04, front: -0.0205, back: -0.0472, half: 0.0134 },
  { high: 0.029, front: -0.0243, back: -0.0463, half: 0.0114 },
  { high: 0.017, front: -0.0265, back: -0.0457, half: 0.0102 },
  { high: 0.007, front: -0.0272, back: -0.0454, half: 0.0098 },
  { high: 0.0005, front: -0.027, back: -0.0454, half: 0.0099 },
];

const PUMP: Omit<ShoePlan, 'topline'> = { toe: ALMOND, heel: SLIM, breast: 3.2 };

export const HEELS: Readonly<Record<'maid' | 'nurse' | 'steward' | 'officer', ShoePlan>> = {
  maid: { toe: ROUND, heel: FULL, breast: 3.2, topline: [13.2, 12.7, 11, 8.7, 6.9, 5.6, 5.1] },
  nurse: { ...PUMP, topline: [13.7, 13.15, 11.4, 8.9, 7, 5.6, 5.1] },
  steward: { ...PUMP, topline: [13.7, 13.15, 11.4, 8.9, 7, 5.6, 5.1] },
  officer: { ...PUMP, topline: [13.7, 13.15, 11.4, 8.9, 7, 5.6, 5.1] },
};

export function insideHeels(turn: number): number {
  return Math.max(...Object.values(HEELS).map((plan: ShoePlan): number => skinTop(plan, turn)));
}

export function footInHeels(lift: number): Last {
  return lastOf(ALMOND, lift);
}

const STYLE = {
  over: 0.0019,
  toeUp: new Vector3(0, 0.45, -0.9),
  maid: {
    strap: { along: 9.35, slant: 0.5, turn: 104, wide: 0.62, thick: 0.0021, over: 0.0012, across: 26 },
    button: { turn: 66, radius: 0.0034, tall: 0.0026 },
    bow: { along: 13.75, lift: 0.0012, wide: 0.0148, tall: 0.0066, deep: 0.0056, tilt: 0.06, tail: 0 },
  },
  nurse: { heart: { along: 14.66, size: 0.0155, deep: 0.0014 } },
  steward: { bar: { along: 13.95, wide: 0.0245, tall: 0.0052, deep: 0.0017 } },
  officer: {
    strap: { along: 2.75, back: 3.05, wide: 0.34, thick: 0.0019, over: 0.0012, across: 44 },
    tab: { from: 2.95, to: 5.7, half: 13, thick: 0.0016, over: 0.0012 },
    buckle: { turn: 84, size: 0.0125, deep: 0.0016, lift: 0.0019 },
  },
} as const;

function around(path: (share: number) => FootPlace, wide: number): (u: number, v: number) => FootPlace {
  return (u: number, v: number): FootPlace => ({ along: path(u).along + (v - 0.5) * wide, turn: path(u).turn });
}

function spotAt(plan: ShoePlan, over: number, place: FootPlace): Spot {
  const surface: FootSurface = overFoot(plan, over);
  return spotOn(surface.cloth, surface.place(place));
}

function bar(): Shape {
  const [half, tall, round] = [0.5, 0.106, 0.06];
  const shape: Shape = new Shape();
  shape.moveTo(-half + round, -tall);
  shape.lineTo(half - round, -tall);
  shape.quadraticCurveTo(half, -tall, half, -tall + round);
  shape.lineTo(half, tall - round);
  shape.quadraticCurveTo(half, tall, half - round, tall);
  shape.lineTo(-half + round, tall);
  shape.quadraticCurveTo(-half, tall, -half, tall - round);
  shape.lineTo(-half, -tall + round);
  shape.quadraticCurveTo(-half, -tall, -half + round, -tall);
  return shape;
}

export function maidHeels(): Pair {
  const { maid: plan } = HEELS;
  const { strap, button, bow: knot } = STYLE.maid;
  const path = (share: number): FootPlace => {
    const turn: number = mix(-strap.turn, strap.turn, share);
    return { along: strap.along - strap.slant * smooth(0, strap.turn, Math.abs(turn)), turn };
  };
  const fastened: FootPlace = path((button.turn / strap.turn + 1) / 2);
  return {
    Mage_Uniform_Maid_Heels: [...shoeOf(plan, 'patent'), onFoot(sheet('patent', strapOf(plan, { ...strap, at: around(path, strap.wide), along: 2 }), 1))],
    Mage_Uniform_Maid_Heels_Bow: [onFoot(bow('satin', placedOn(spotAt(plan, STYLE.over, { along: knot.along, turn: 0 }), STYLE.toeUp, knot.lift), knot))],
    Mage_Uniform_Maid_Heels_Button: [onFoot(stud('cloth', spotAt(plan, strap.over + strap.thick, fastened), button.radius, button.tall))],
  };
}

export function nurseHeels(): Pair {
  const { nurse: plan } = HEELS;
  const { along, size, deep } = STYLE.nurse.heart;
  return {
    Mage_Uniform_Nurse_Heels: shoeOf(plan, 'patent'),
    Mage_Uniform_Nurse_Heels_Heart: [onFoot(emblem('cloth', heart(), spotAt(plan, STYLE.over, { along, turn: 0 }), { size, deep, up: STYLE.toeUp }))],
  };
}

export function stewardHeels(): Pair {
  const { steward: plan } = HEELS;
  const { along, wide, deep } = STYLE.steward.bar;
  return {
    Mage_Uniform_Steward_Heels: shoeOf(plan, 'patent'),
    Mage_Uniform_Steward_Heels_Brass: [onFoot(emblem('brass', bar(), spotAt(plan, STYLE.over, { along, turn: 0 }), { size: wide, deep, up: STYLE.toeUp }))],
  };
}

export function officerHeels(): Pair {
  const { officer: plan } = HEELS;
  const { strap, tab, buckle: clasp } = STYLE.officer;
  const path = (share: number): FootPlace => {
    const turn: number = mix(-180, 180, share);
    return { along: mix(strap.along, strap.back, smooth(0, 180, Math.abs(turn))), turn };
  };
  return {
    Mage_Uniform_Officer_Heels: [
      ...shoeOf(plan, 'patent'),
      onFoot(sheet('patent', strapOf(plan, { ...strap, at: around(path, strap.wide), along: 2 }), 1)),
      onFoot(sheet('patent', strapOf(plan, { ...tab, at: (u: number, v: number): FootPlace => ({ along: mix(tab.from, tab.to, v), turn: 180 + mix(-tab.half, tab.half, u) }), across: 3, along: 10, seam: 0 }), 1)),
    ],
    Mage_Uniform_Officer_Heels_Brass: [onFoot(emblem('brass', buckle(), spotAt(plan, strap.over, path((clasp.turn / 180 + 1) / 2)), { size: clasp.size, deep: clasp.deep, lift: clasp.lift }))],
  };
}

export const PAIRS: readonly (() => Pair)[] = [maidHeels, nurseHeels, stewardHeels, officerHeels];
