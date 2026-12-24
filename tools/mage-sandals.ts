import { Vector3 } from 'three';
import { smooth, type ClothPart } from './mage-cloth-shape.ts';
import { BARE_TOES } from './mage-bare-foot.ts';
import type { ToePlan } from './mage-foot.ts';
import { FULL, SLIM } from './mage-heel-styles.ts';
import { heelOf, onFoot, onHeel, type Fitted, type FootPlace, type HeelRow, type Pair } from './mage-heels.ts';
import type { BareLeg } from './mage-leg-run.ts';
import { emblem, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { between, clothOf, footbedOf, overLeg, plateOn, ribbonOn, ringAt, spotOver, type Over } from './mage-shoe-kit.ts';
import { mix, sheet, steps, type Grid, type Spot } from './mage-tailor.ts';

const OUTLINE: ToePlan = { long: 0.0452, half: 0.0222, high: 0.03, low: 0.0062, spring: 0.0026, taper: 0.58, blunt: 0.5 };
const BED = { outline: OUTLINE, from: 7.05, rows: 24, arch: 0.0032, ball: 0.0052, rim: 0.0013 } as const;
const SKIN = { shaft: 0.0021, foot: 0.0005 } as const;

function lowered(heel: readonly HeelRow[]): readonly HeelRow[] {
  return [{ high: 0.0624, front: -0.0148, back: -0.0468, half: 0.0164 }, ...heel.slice(1)];
}

const HEEL = {
  slim: { heel: lowered(SLIM), breast: 3.2 },
  full: { heel: lowered(FULL), breast: 3.2 },
} as const;

const STRIDER = {
  strap: { wide: 0.0078, thick: 0.0017, turn: 142 },
  spine: { wide: 0.0078, thick: 0.0014, from: 14.3, pieces: 44 },
  back: { wide: 0.0082, thick: 0.0014, from: 6.6, pieces: 30 },
  rings: [2.7, 0.55, -1.3, -3.15, -5, -6.85, -8.7, -10.5],
  sag: 0.34,
  instep: [8.4, 10.9],
  toe: { along: 14.35, wide: 0.0104, turn: 128 },
  stud: { radius: 0.0031, tall: 0.0018 },
  buckle: { rings: [2, 4, 6], turn: 78, size: 0.0092, deep: 0.0013 },
} as const;

function across(over: Over, along: number, turn: number, wide: number, thick: number, bend: number = 0): ClothPart {
  return clothOf('leather', ribbonOn(over, { path: between({ along, turn: -turn }, { along, turn }, (share: number): number => -bend * Math.sin(share * Math.PI)), wide, thick, pieces: 22 }));
}

function based(heel: typeof HEEL.slim, material: string): readonly Fitted[] {
  return [onFoot(clothOf(material, footbedOf(BED))), onHeel(clothOf(material, heelOf(heel)))];
}

export function striderSandals(leg: BareLeg): Pair {
  const over: Over = overLeg(leg, BARE_TOES, SKIN);
  const { strap, spine, back, rings, sag, instep, toe, stud: knob, buckle: clasp } = STRIDER;
  const top: number = rings.at(-1) ?? 0;
  const bent = (along: number): ((turn: number) => number) => (turn: number): number => along + sag * Math.cos((turn * Math.PI) / 180);
  return {
    Mage_Shoe_Strider: [
      onFoot(across(over, toe.along, toe.turn, toe.wide, strap.thick)),
      ...instep.map((along: number): Fitted => onFoot(across(over, along, strap.turn, strap.wide, strap.thick, 0.5))),
      ...rings.map((along: number): Fitted => onFoot(clothOf('leather', ribbonOn(over, { path: ringAt(bent(along)), wide: strap.wide, thick: strap.thick, pieces: 34 })))),
      onFoot(clothOf('leather', ribbonOn(over, { path: between({ along: spine.from, turn: 0 }, { along: top + sag, turn: 0 }), wide: spine.wide, thick: spine.thick, pieces: spine.pieces }))),
      onFoot(clothOf('leather', ribbonOn(over, { path: between({ along: back.from, turn: 180 }, { along: top - sag, turn: 180 }), wide: back.wide, thick: back.thick, pieces: back.pieces }))),
    ],
    Mage_Shoe_Strider_Sole: based(HEEL.full, 'leather'),
    Mage_Shoe_Strider_Brass: [
      ...[toe.along, ...instep, ...rings].map((along: number, index: number): Fitted => onFoot(stud('brass', spotOver(over, { along: index < 3 ? along - (index === 0 ? 0 : 0.5) : along + sag, turn: 0 }, strap.thick), knob.radius, knob.tall))),
      ...clasp.rings.map((ring: number): Fitted => {
        const along: number = rings[ring] ?? 0;
        return onFoot(emblem('brass', buckle(), spotOver(over, { along: bent(along)(clasp.turn), turn: clasp.turn }, strap.thick * 0.8), { size: clasp.size, deep: clasp.deep }));
      }),
    ],
  };
}

const FORKSTEP = {
  ankle: { along: 2.55, tip: 0.5, wide: 0.0096, thick: 0.0018 },
  vee: { side: { along: 14.5, turn: 130 }, middle: 11.5, wide: 0.0068, thick: 0.0015 },
  stem: { wide: 0.0062, thick: 0.0014 },
  heel: { from: 3, to: 7.5, half: 46, thick: 0.0016 },
  gem: { along: 11.7, radius: 0.0052, tall: 0.0036, bezel: 0.0066, rim: 0.0016 },
  spark: { along: 2.55, radius: 0.0033, tall: 0.0026 },
  wing: { along: 2.1, turn: 96, out: 0.0012, blades: [[8, 0.088, 0.0172], [27, 0.084, 0.0168], [46, 0.071, 0.0156], [66, 0.053, 0.0138]], spread: 0.42, bow: 0.13, rows: 10, columns: 4, ridge: 0.0009, thick: 0.0006, step: 0.0011 },
} as const;

function blade(root: Vector3, [rise, long, wide]: readonly [number, number, number], index: number): ClothPart {
  const { spread, bow, rows, columns, ridge, thick, step } = FORKSTEP.wing;
  const angle: number = (rise * Math.PI) / 180;
  const onward: Vector3 = new Vector3(0, Math.sin(angle), -Math.cos(angle));
  const side: Vector3 = new Vector3(0, Math.cos(angle), Math.sin(angle));
  const face = (sign: 1 | -1): ClothPart => {
    const grid: Grid = steps(rows).map((along: number): readonly Vector3[] => steps(columns).map((over: number): Vector3 => {
      const half: number = (wide / 2) * Math.sin(Math.PI * mix(0.2, 1, along) ** 0.8) ** 0.7;
      const at: number = (over * 2 - 1) * (along === 1 ? 0 : half);
      return root.clone().addScaledVector(onward, along * long).addScaledVector(side, at + bow * long * along ** 2)
        .setX(root.x + index * step + spread * long * along ** 1.3 + sign * (thick + ridge * (1 - Math.abs(over * 2 - 1))));
    }));
    return sheet('feather', { grid, facing: sign }, 1);
  };
  const [out, back] = [face(1), face(-1)];
  return { material: 'feather', positions: [...out.positions, ...back.positions], normals: [...out.normals, ...back.normals], uvs: [...out.uvs, ...back.uvs], indices: [...out.indices, ...back.indices.map((corner: number): number => corner + out.positions.length / 3)] };
}

export function forkstepSandals(leg: BareLeg): Pair {
  const over: Over = overLeg(leg, BARE_TOES, SKIN);
  const { ankle, vee, stem, heel, gem, spark, wing } = FORKSTEP;
  const round = (turn: number): number => ankle.along + ankle.tip * Math.cos((turn * Math.PI) / 180);
  const fastened: Spot = spotOver(over, { along: wing.along, turn: wing.turn }, ankle.thick);
  const root: Vector3 = fastened.at.clone().addScaledVector(fastened.normal, wing.out);
  const held = (part: ClothPart): Fitted => ({ part, hold: fastened.at });
  return {
    Mage_Shoe_Forkstep: [
      ...based(HEEL.slim, 'brass'),
      ...([-1, 1] as const).map((side: number): Fitted => onFoot(clothOf('brass', ribbonOn(over, { path: between({ along: vee.side.along, turn: side * vee.side.turn }, { along: vee.middle, turn: 0 }), wide: vee.wide, thick: vee.thick, pieces: 14 })))),
      onFoot(clothOf('brass', ribbonOn(over, { path: between({ along: vee.middle, turn: 0 }, { along: round(0), turn: 0 }), wide: stem.wide, thick: stem.thick, pieces: 16 }))),
      onFoot(clothOf('brass', ribbonOn(over, { path: ringAt(round), wide: ankle.wide, thick: ankle.thick, pieces: 36 }))),
      onFoot(clothOf('brass', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: mix(round(180), heel.to, v), turn: 180 + mix(-1, 1, u) * mix(16, heel.half, v ** 1.4) }), across: 10, along: 8, thick: heel.thick }))),
      onFoot(stud('brass', spotOver(over, { along: gem.along, turn: 0 }, vee.thick * 0.4), gem.bezel, gem.rim * 1.9)),
    ],
    Mage_Shoe_Forkstep_Wings: wing.blades.map((plan: readonly [number, number, number], index: number): Fitted => held(blade(root, plan, wing.blades.length - 1 - index))),
    Mage_Shoe_Forkstep_Gem: [
      onFoot(stud('gem', spotOver(over, { along: gem.along, turn: 0 }, vee.thick + gem.rim * 0.8), gem.radius, gem.tall)),
      held(stud('gem', { at: root, normal: fastened.normal }, spark.radius * 1.5, spark.tall * 2.2)),
    ],
  };
}

const MIST = {
  toe: { wide: 0.0064, thick: 0.0014, one: [{ along: 14.9, turn: -128 }, { along: 12.1, turn: 132 }], other: [{ along: 12.1, turn: -132 }, { along: 14.9, turn: 128 }] },
  cup: { from: 3.4, to: 7.5, low: 58, high: 20, thick: 0.0016 },
  wrap: { wide: 0.0062, thick: 0.0014, from: 4.1, to: -0.6, rise: 400, turns: 760, pieces: 84 },
  crystals: { radius: 0.0024, tall: 0.0019, toe: [0.26, 0.38, 0.5, 0.62, 0.74], ankle: [-54, -36, -18, 0, 18, 36, 54] },
} as const;

export function mistSandals(leg: BareLeg): Pair {
  const over: Over = overLeg(leg, BARE_TOES, SKIN);
  const { toe, cup, wrap, crystals } = MIST;
  const wound = (share: number): FootPlace => {
    const turn: number = -180 + wrap.turns * share;
    return { along: mix(wrap.from, wrap.to, Math.min(1, (share * wrap.turns) / wrap.rise)) + 0.4 * Math.cos((turn * Math.PI) / 180), turn };
  };
  const gemAt = (place: FootPlace): Fitted => onFoot(stud('gem', spotOver(over, place, toe.thick * 0.9), crystals.radius, crystals.tall));
  const [one, other] = [between(toe.one[0], toe.one[1]), between(toe.other[0], toe.other[1])];
  const passes = (turn: number): readonly FootPlace[] => [0, 1].map((pass: number): FootPlace => wound((180 + turn + pass * 360) / wrap.turns));
  return {
    Mage_Shoe_Mist: [
      ...based(HEEL.slim, 'patent'),
      ...[one, other].map((path: (share: number) => FootPlace): Fitted => onFoot(clothOf('patent', ribbonOn(over, { path, wide: toe.wide, thick: toe.thick, pieces: 22 })))),
      onFoot(clothOf('patent', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: mix(cup.from, cup.to, v), turn: 180 + mix(-1, 1, u) * mix(cup.high, cup.low, smooth(0, 1, v)) }), across: 12, along: 8, thick: cup.thick }))),
      onFoot(clothOf('patent', ribbonOn(over, { path: wound, wide: wrap.wide, thick: wrap.thick, pieces: wrap.pieces }))),
    ],
    Mage_Shoe_Mist_Crystals: [...crystals.toe.map((share: number): Fitted => gemAt(one(share))), ...crystals.toe.filter((share: number): boolean => share !== 0.5).map((share: number): Fitted => gemAt(other(share))), ...crystals.ankle.flatMap((turn: number): readonly Fitted[] => passes(turn).map(gemAt))],
  };
}
