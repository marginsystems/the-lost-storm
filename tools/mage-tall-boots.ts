import { Shape, Vector3 } from 'three';
import { smooth, type ClothPart } from './mage-cloth-shape.ts';
import type { ToePlan } from './mage-foot.ts';
import { ALMOND, FULL, ROUND } from './mage-heel-styles.ts';
import { heelOf, onFoot, onHeel, soleOf, toplineAt, type Fitted, type FootPlace, type HeelRow, type Pair } from './mage-heels.ts';
import type { BareLeg } from './mage-leg-run.ts';
import { bow, emblem, piping, placedOn, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { edgeOf } from './mage-ankle-boots.ts';
import { between, bootOf, clothOf, cordOn, overLeg, plateOn, ribbonOn, ringAt, spotOver, type BootPlan, type Over } from './mage-shoe-kit.ts';
import { mix, raised, steps, type Spot } from './mage-tailor.ts';

const UP: Vector3 = new Vector3(0, 1, 0.001);

function wave(turn: number, waves: number): number {
  return Math.sin((turn * waves * Math.PI) / 180);
}

const SLOUCH = { loose: 0.0034, fold: 0.0028, every: 1.62, sway: [0.42, 0.24], lean: 0.3 } as const;

function slouch(along: number, turn: number): number {
  const { loose, fold, every, sway: [once, twice], lean } = SLOUCH;
  const full: number = smooth(-4.1, -2.6, along) * (1 - smooth(2.2, 4.6, along));
  return loose * (1 - smooth(-2.6, 3.4, along)) + full * fold * (1 + Math.sin((2 * Math.PI * (along + once * wave(turn, 1) + twice * wave(turn, 2) - lean)) / every));
}

const MUDCAKED = {
  plan: { toe: ROUND, heel: FULL, breast: 3.2, topline: [-4.2, -4.25, -4.35, -4.45, -4.5, -4.5, -4.5], flare: slouch } satisfies BootPlan,
  cuff: { deep: 2.15, wave: 0.16, thick: 0.0034, across: 44, along: 5 },
  tie: { along: [2.35, 2.95], radius: 0.0017, turn: 58, fall: [0.03, 0.036], bead: 0.0036 },
} as const;

function collar(over: Over, topline: readonly number[], { deep, wave: swing, thick, across, along }: typeof MUDCAKED.cuff, lift: (along: number, turn: number) => number): ClothPart {
  return clothOf('suede', plateOn(over, {
    at: (u: number, v: number): FootPlace => {
      const turn: number = u * 360 - 180;
      return { along: toplineAt(topline, turn) - 0.12 + v * (deep + swing * wave(turn, 5)), turn };
    },
    across, along, thick: (_: number, v: number): number => thick * (0.8 + 0.35 * Math.sin(v * Math.PI)),
    lift: ({ along: down, turn }: FootPlace): number => lift(Math.min(down, -2.6), turn),
  }));
}

export function mudcakedBoots(leg: BareLeg): Pair {
  const { plan, cuff, tie } = MUDCAKED;
  const over: Over = overLeg(leg, plan.toe);
  const raise = ({ along, turn }: FootPlace): number => slouch(along, turn) + 0.0008;
  const knot: Spot = spotOver(over, { along: 2.65, turn: tie.turn }, raise({ along: 2.65, turn: tie.turn }) + tie.radius);
  const hanging = (fall: number, side: number): readonly ClothPart[] => {
    const path: readonly Vector3[] = [0, 0.4, 0.75, 1].map((share: number): Vector3 => raised(knot, 0.002 + 0.003 * Math.sin(share * Math.PI)).add(new Vector3(side * 0.006 * share, -fall * share, 0.005 * share)));
    const end: Vector3 | undefined = path.at(-1);
    return end === undefined ? [] : [piping('leather', path, tie.radius * 0.8), stud('leather', { at: end, normal: new Vector3(0, -1, 0) }, tie.bead, tie.bead * 1.5)];
  };
  return {
    Mage_Shoe_Mudcaked: [onFoot(clothOf('suede', bootOf(over, plan)))],
    Mage_Shoe_Mudcaked_Cuff: [onFoot(collar(over, plan.topline, cuff, slouch))],
    Mage_Shoe_Mudcaked_Sole: [
      onFoot(clothOf('leather', soleOf(plan))),
      onHeel(clothOf('leather', heelOf(plan))),
      ...tie.along.map((along: number): Fitted => onFoot(cordOn(over, 'leather', steps(40).slice(0, -1).map((share: number): FootPlace => ({ along: along + 0.18 * wave(share * 360, 1), turn: share * 360 - 180 })), tie.radius, { lift: raise, closed: true }))),
      onFoot(stud('leather', knot, tie.radius * 2.6, tie.radius * 1.8)),
      ...tie.fall.flatMap((fall: number, index: number): readonly Fitted[] => hanging(fall, index === 0 ? -1 : 1).map((part: ClothPart): Fitted => ({ part, hold: knot.at }))),
    ],
  };
}

const WARDEN = {
  plan: { toe: ALMOND, heel: FULL, breast: 3.2, topline: [-23.4, -23.35, -23.1, -22.7, -22.2, -21.9, -21.8] } satisfies BootPlan,
  band: { deep: 1.35, thick: 0.0019 },
  laces: { turn: 13, from: -20.2, to: -14.6, rows: 6, radius: 0.0013, eyelet: 0.0025 },
  belts: [{ along: -9.4, tip: 0.35, wide: 0.0112, turn: 52 }, { along: 1.7, tip: 0.35, wide: 0.0094, turn: 74 }],
  thick: 0.002,
  buckle: { size: 0.0168, deep: 0.002 },
  seam: 0.0009,
} as const;

function crossed(over: Over, material: string, { turn, from, to, rows, radius }: { readonly turn: number; readonly from: number; readonly to: number; readonly rows: number; readonly radius: number }, middle: number, lift: number): readonly ClothPart[] {
  return Array.from({ length: rows }, (_: unknown, row: number): readonly ClothPart[] => {
    const [high, low] = [mix(from, to, row / rows), mix(from, to, (row + 1) / rows)];
    return ([-1, 1] as const).map((side: number): ClothPart => cordOn(over, material, steps(4).map((share: number): FootPlace => ({ along: mix(high, low, share), turn: middle + side * mix(-turn, turn, share) })), radius, { lift: lift + (side > 0 ? radius * 0.9 : 0) }));
  }).flat();
}

function bent({ along, tip }: { readonly along: number; readonly tip: number }): (turn: number) => number {
  return (turn: number): number => along + tip * Math.cos((turn * Math.PI) / 180);
}

export function wardenBoots(leg: BareLeg): Pair {
  const { plan, band, laces, belts, thick, buckle: clasp, seam } = WARDEN;
  const over: Over = overLeg(leg, plan.toe);
  const eyelets: readonly FootPlace[] = steps(laces.rows).flatMap((share: number): readonly FootPlace[] => [-1, 1].map((side: number): FootPlace => ({ along: mix(laces.from, laces.to, share), turn: 180 + side * laces.turn })));
  return {
    Mage_Shoe_Warden: [onFoot(clothOf('leather', bootOf(over, plan)))],
    Mage_Shoe_Warden_Trim: [
      onFoot(clothOf('leather', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: toplineAt(plan.topline, u * 360 - 180) - 0.06 + v * band.deep, turn: u * 360 - 180 }), across: 48, along: 3, thick: band.thick }))),
      ...belts.map((belt: (typeof belts)[number]): Fitted => onFoot(clothOf('leather', ribbonOn(over, { path: ringAt(bent(belt)), wide: belt.wide, thick, pieces: 44 })))),
      onFoot(clothOf('leather', soleOf(plan))),
      onHeel(clothOf('leather', heelOf(plan))),
      ...crossed(over, 'leather', laces, 180, 0.0006).map(onFoot),
      onFoot(cordOn(over, 'leather', steps(24).map((share: number): FootPlace => ({ along: mix(-13.6, 6, share), turn: 180 })), seam)),
    ],
    Mage_Shoe_Warden_Brass: [
      ...belts.map((belt: (typeof belts)[number]): Fitted => onFoot(emblem('brass', buckle(), spotOver(over, { along: bent(belt)(belt.turn), turn: belt.turn }, thick * 0.8), { size: clasp.size, deep: clasp.deep }))),
      ...eyelets.map((place: FootPlace): Fitted => onFoot(stud('brass', spotOver(over, place, 0), laces.eyelet, laces.eyelet * 0.5))),
    ],
  };
}

const RUNNER: ToePlan = { long: 0.0515, half: 0.0228, high: 0.0342, low: 0.0058, spring: 0.0042, taper: 0.64, blunt: 0.5 };

const STORMRUNNER = {
  plan: { toe: RUNNER, heel: FULL, breast: 3.2, topline: [-5.6, -5.75, -6, -6.15, -6.2, -6.2, -6.2], flare: (along: number): number => 0.0014 * (1 - smooth(-5.6, -4.2, along)) } satisfies BootPlan,
  tongue: { from: -6.2, to: 11.2, high: 21, low: 13, thick: 0.0011 },
  laces: { turn: 17, from: -5, to: 10.3, rows: 10, radius: 0.00135, eyelet: 0.0027 },
  bow: { along: -5.2, wide: 0.0215, tall: 0.0056, deep: 0.006, tilt: -0.24, tail: 0.034, lift: 0.0034 },
  band: { deep: 0.95, thick: 0.0022 },
  counter: { from: 3.9, to: 8.4, low: 74, high: 34, thick: 0.0011 },
} as const;

export function stormrunnerBoots(leg: BareLeg): Pair {
  const { plan, tongue, laces, bow: knot, band, counter } = STORMRUNNER;
  const over: Over = overLeg(leg, plan.toe);
  const eyelets: readonly FootPlace[] = steps(laces.rows).flatMap((share: number): readonly FootPlace[] => [-1, 1].map((side: number): FootPlace => ({ along: mix(laces.from, laces.to, share), turn: side * laces.turn * 1.12 })));
  return {
    Mage_Shoe_Stormrunner: [onFoot(clothOf('leather', bootOf(over, plan)))],
    Mage_Shoe_Stormrunner_Dark: [
      onFoot(clothOf('leather', soleOf(plan))),
      onHeel(clothOf('leather', heelOf(plan))),
      onFoot(clothOf('leather', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: toplineAt(plan.topline, u * 360 - 180) - 0.05 + v * band.deep, turn: u * 360 - 180 }), across: 44, along: 3, thick: band.thick, lift: 0.0012 }))),
      onFoot(clothOf('leather', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: mix(counter.from, counter.to, v), turn: 180 + mix(-1, 1, u) * mix(counter.high, counter.low, smooth(0, 0.7, v)) }), across: 14, along: 8, thick: counter.thick }))),
    ],
    Mage_Shoe_Stormrunner_Pale: [
      onFoot(clothOf('leather', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: mix(tongue.from, tongue.to, v), turn: mix(-1, 1, u) * mix(tongue.high, tongue.low, v) }), across: 6, along: 40, thick: tongue.thick }))),
    ],
    Mage_Shoe_Stormrunner_Laces: [
      ...crossed(over, 'cloth', laces, 0, tongue.thick + 0.0009).map(onFoot),
      onFoot(bow('cloth', placedOn(spotOver(over, { along: knot.along, turn: 0 }, tongue.thick), UP, knot.lift), knot)),
      ...eyelets.map((place: FootPlace): Fitted => onFoot(stud('cloth', spotOver(over, place, 0.0004), laces.eyelet, laces.eyelet * 0.55))),
    ],
  };
}

const POINTED: ToePlan = { long: 0.062, half: 0.0214, high: 0.0318, low: 0.0054, spring: 0.0056, taper: 0.96, blunt: 0.62 };

const CUBAN: readonly HeelRow[] = [
  { high: 0.0665, front: -0.0115, back: -0.0493, half: 0.0188 },
  { high: 0.054, front: -0.0115, back: -0.0487, half: 0.0179 },
  { high: 0.04, front: -0.0162, back: -0.0468, half: 0.0161 },
  { high: 0.025, front: -0.0204, back: -0.045, half: 0.0147 },
  { high: 0.01, front: -0.0234, back: -0.0437, half: 0.0138 },
  { high: 0.0005, front: -0.024, back: -0.0432, half: 0.0137 },
];

function open(along: number): number {
  return 0.0074 * (1 - smooth(-7.6, 0.4, along));
}

function openAt({ along }: FootPlace): number {
  return open(along);
}

interface Flame {
  readonly from: number;
  readonly to: number;
  readonly wide: number;
  readonly neck: number;
}

const MILLRUN = {
  plan: { toe: POINTED, heel: CUBAN, breast: 3.6, topline: [-5.5, -6.35, -7.5, -7.95, -7.6, -6.7, -6], flare: open } satisfies BootPlan,
  rim: 0.0014,
  stitch: { radius: 0.00095, flames: [{ from: -1, to: -7, wide: 40, neck: 8 }, { from: -1.9, to: -6.3, wide: 26, neck: 5 }], short: 1.7, pieces: 16, tips: [{ from: 13.9, dip: 2.1, half: 64 }, { from: 13.35, dip: 1.85, half: 60 }], sewn: 10 },
  pull: { over: 0.75, deep: 1.7, half: 11, thick: 0.0018 },
  harness: { along: 2.55, tip: 0.4, wide: 0.0088, thick: 0.002, instep: { along: 7.6, turn: 140 } },
  gem: { bezel: 0.0066, rim: 0.0019, radius: 0.0049, tall: 0.0038 },
  spur: { along: 4.9, half: 96, tall: 0.42, thick: 0.0024, shank: 0.021, drop: 0.004, radius: 0.0023, star: 0.0128, deep: 0.0018 },
} as const;

function star(points: number, inner: number): Shape {
  const shape: Shape = new Shape();
  for (let index: number = 0; index < points * 2; index += 1) {
    const [angle, far] = [(index * Math.PI) / points, index % 2 === 0 ? 1 : inner];
    if (index === 0) shape.moveTo(Math.sin(angle) * far, Math.cos(angle) * far);
    else shape.lineTo(Math.sin(angle) * far, Math.cos(angle) * far);
  }
  shape.closePath();
  return shape;
}

function spurs(over: Over): readonly Fitted[] {
  const { along, half, tall, thick, shank, drop, radius, star: size, deep } = MILLRUN.spur;
  const back: Spot = spotOver(over, { along, turn: 180 }, thick);
  const end: Vector3 = back.at.clone().add(new Vector3(0, -drop, -shank));
  const held = (part: ClothPart): Fitted => ({ part, hold: back.at });
  const band: ClothPart = clothOf('brass', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: along + mix(-tall, tall, v) + 0.9 * (Math.abs(u * 2 - 1) ** 2), turn: 180 + mix(-half, half, u) }), across: 22, along: 2, thick }));
  return [
    held(band),
    held(piping('brass', [back.at.clone().add(new Vector3(0, 0, 0.002)), back.at.clone().lerp(end, 0.5).add(new Vector3(0, 0.0012, 0)), end], radius)),
    held(emblem('brass', star(8, 0.62), { at: end.clone().add(new Vector3(-deep / 2, 0, -size * 0.35)), normal: new Vector3(1, 0, 0) }, { size, deep })),
  ];
}

export function millrunBoots(leg: BareLeg): Pair {
  const { plan, rim, stitch, pull, harness, gem } = MILLRUN;
  const over: Over = overLeg(leg, plan.toe);
  const round: (turn: number) => number = bent(harness);
  const flame = ({ from, to, wide, neck }: Flame, middle: number): readonly FootPlace[] => {
    const side = (sign: number): readonly FootPlace[] => steps(stitch.pieces / 2).map((share: number): FootPlace => ({ along: mix(from, to, share), turn: middle + sign * (wide * Math.sin(share * Math.PI) ** 1.2 * (0.72 + 0.28 * Math.cos(share * Math.PI * 4)) + neck * share * (1 - share)) }));
    return [...side(1), ...side(-1).toReversed().slice(1, -1)];
  };
  const concho = (place: FootPlace): readonly [Fitted, Fitted] => [
    onFoot(stud('brass', spotOver(over, place, harness.thick * 0.7), gem.bezel, gem.rim * 1.8)),
    onFoot(stud('gem', spotOver(over, place, harness.thick * 0.7 + gem.rim), gem.radius, gem.tall)),
  ];
  const conchos: readonly (readonly [Fitted, Fitted])[] = [concho({ along: round(0), turn: 0 }), concho({ along: round(90), turn: 90 })];
  return {
    Mage_Shoe_Millrun: [
      onFoot(clothOf('leather', bootOf(over, plan))),
      ...[-90, 90].map((turn: number): Fitted => onFoot(clothOf('leather', plateOn(over, { at: (u: number, v: number): FootPlace => ({ along: toplineAt(plan.topline, turn) + mix(-pull.over * 0.1, pull.deep, v), turn: turn + mix(-pull.half, pull.half, u) }), across: 3, along: 5, thick: pull.thick, lift: openAt })))),
    ],
    Mage_Shoe_Millrun_Dark: [
      onFoot(clothOf('leather', soleOf(plan))),
      onHeel(clothOf('leather', heelOf(plan))),
      onFoot(clothOf('leather', ribbonOn(over, { path: ringAt(round), wide: harness.wide, thick: harness.thick, pieces: 40, lift: openAt }))),
      onFoot(clothOf('leather', ribbonOn(over, { path: between({ along: harness.instep.along, turn: -harness.instep.turn }, { along: round(0) + 0.5, turn: 0 }), wide: harness.wide * 0.8, thick: harness.thick * 0.8, pieces: 18, lift: openAt }))),
      onFoot(clothOf('leather', ribbonOn(over, { path: between({ along: round(0) + 0.5, turn: 0 }, { along: harness.instep.along, turn: harness.instep.turn }), wide: harness.wide * 0.8, thick: harness.thick * 0.8, pieces: 18, lift: openAt }))),
    ],
    Mage_Shoe_Millrun_Brass: [
      onFoot(cordOn(over, 'brass', edgeOf(plan.topline), rim, { closed: true, lift: openAt })),
      ...stitch.flames.flatMap((sewn: Flame): readonly Fitted[] => [-90, 90, 0, 180].map((middle: number): Fitted => onFoot(cordOn(over, 'brass', flame({ ...sewn, to: sewn.to + (middle % 180 === 0 ? stitch.short : 0) }, middle), stitch.radius, { lift: openAt, closed: true })))),
      ...stitch.tips.map(({ from, dip, half }: (typeof stitch.tips)[number]): Fitted => onFoot(cordOn(over, 'brass', steps(stitch.sewn).map((share: number): FootPlace => ({ along: from + dip * (1 - Math.abs(share * 2 - 1) ** 1.3), turn: mix(-half, half, share) })), stitch.radius))),
      ...conchos.map(([bezel]: readonly [Fitted, Fitted]): Fitted => bezel),
      ...spurs(over),
    ],
    Mage_Shoe_Millrun_Gem: conchos.map(([, stone]: readonly [Fitted, Fitted]): Fitted => stone),
  };
}
