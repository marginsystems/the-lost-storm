import type { ToePlan } from './mage-foot.ts';
import { ALMOND, SLIM } from './mage-heel-styles.ts';
import { heelBand, heelOf, onFoot, onHeel, soleOf, toplineAt, type Fitted, type FootPlace, type HeelRow, type Pair } from './mage-heels.ts';
import type { BareLeg } from './mage-leg-run.ts';
import { emblem, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { between, bootOf, clothOf, cordOn, overLeg, ribbonOn, ringAt, shellOn, spotOver, type BootPlan, type Over } from './mage-shoe-kit.ts';
import { steps } from './mage-tailor.ts';

const EDGE: number = 36;

const TRAVELLER = {
  plan: { toe: ALMOND, heel: SLIM, breast: 3.2, topline: [2.5, 1.75, 0.75, 0.2, 0, -0.05, 0] } satisfies BootPlan,
  rim: 0.0013,
  strap: { along: 3.05, back: 2.35, wide: 0.0086, thick: 0.0019 },
  buckle: { turn: 74, size: 0.0142, deep: 0.0018 },
  loop: { turn: 104, wide: 0.0034, thick: 0.0032 },
  tip: { from: 0.8, to: 0.985, lift: 0.0007 },
  star: { along: 0.9, turn: 180, radius: 0.0034, tall: 0.002 },
} as const;

export function edgeOf(topline: readonly number[], under: number = 0): readonly FootPlace[] {
  return steps(EDGE).slice(0, -1).map((share: number): FootPlace => ({ along: toplineAt(topline, share * 360 - 180) + under, turn: share * 360 - 180 }));
}

export function travellerBoots(leg: BareLeg): Pair {
  const { plan, rim, strap, buckle: clasp, loop, tip, star } = TRAVELLER;
  const over: Over = overLeg(leg, plan.toe);
  const round = (turn: number): number => (strap.along + strap.back) / 2 + ((strap.along - strap.back) / 2) * Math.cos((turn * Math.PI) / 180);
  return {
    Mage_Shoe_Traveller: [
      onFoot(clothOf('leather', bootOf(over, plan))),
      onFoot(clothOf('leather', soleOf(plan))),
      onHeel(clothOf('leather', heelOf(plan))),
      onFoot(clothOf('leather', ribbonOn(over, { path: ringAt(round), wide: strap.wide, thick: strap.thick, pieces: 40 }))),
    ],
    Mage_Shoe_Traveller_Gold: [
      onFoot(cordOn(over, 'storm_filigree', edgeOf(plan.topline), rim, { closed: true })),
      onFoot(emblem('storm_filigree', buckle(), spotOver(over, { along: round(clasp.turn), turn: clasp.turn }, strap.thick * 0.8), { size: clasp.size, deep: clasp.deep })),
      onFoot(clothOf('storm_filigree', ribbonOn(over, { path: between({ along: round(loop.turn) - 0.34, turn: loop.turn }, { along: round(loop.turn) + 0.34, turn: loop.turn }), wide: loop.wide, thick: loop.thick, pieces: 4 }))),
      onHeel(clothOf('storm_filigree', heelBand(plan, tip))),
      onFoot(stud('storm_filigree', spotOver(over, star, 0), star.radius, star.tall)),
    ],
  };
}

const BLUNT: ToePlan = { long: 0.049, half: 0.0236, high: 0.0372, low: 0.0066, spring: 0.0032, taper: 0.5, blunt: 0.42 };

export const BLOCK: readonly HeelRow[] = [
  { high: 0.0665, front: -0.0085, back: -0.0494, half: 0.0196 },
  { high: 0.05, front: -0.0088, back: -0.049, half: 0.0189 },
  { high: 0.034, front: -0.0096, back: -0.0486, half: 0.0184 },
  { high: 0.018, front: -0.0102, back: -0.0484, half: 0.0182 },
  { high: 0.0005, front: -0.0104, back: -0.0484, half: 0.0182 },
];

const IRONSHOD = {
  plan: { toe: BLUNT, heel: BLOCK, breast: 4, topline: [-1.35, -1.3, -1.1, -0.85, -0.95, -1.15, -1.25], flare: (along: number): number => 0.0016 * Math.exp(-(((along + 1) / 0.9) ** 2)) } satisfies BootPlan,
  sole: { thick: 0.0043, out: 0.0016 },
  cap: { from: 14.9, bend: 0.8, lift: 0.0014, rows: 9 },
  counter: { from: 0.86, to: 0.99, lift: 0.0008 },
  strap: { wide: 0.0112, thick: 0.0021, ankle: 1.55, instep: 8.5, turn: 126 },
  buckle: { turn: 68, size: 0.0192, deep: 0.0024 },
  studs: { each: 24, under: 0.62, radius: 0.0025, tall: 0.0018, row: 5 },
} as const;

export function ironshodBoots(leg: BareLeg): Pair {
  const { plan, sole, cap, counter, strap, buckle: clasp, studs } = IRONSHOD;
  const over: Over = overLeg(leg, plan.toe);
  const front = (turn: number): number => cap.from + cap.bend * (1 - Math.cos((turn * Math.PI) / 180)) * 0.5;
  const instep: (share: number) => FootPlace = between({ along: strap.instep, turn: -strap.turn }, { along: strap.instep, turn: strap.turn }, (share: number): number => -0.7 * Math.sin(share * Math.PI));
  return {
    Mage_Shoe_Ironshod: [
      onFoot(clothOf('leather', bootOf(over, plan))),
      onFoot(clothOf('leather', ribbonOn(over, { path: ringAt(strap.ankle), wide: strap.wide, thick: strap.thick, pieces: 40 }))),
      onFoot(clothOf('leather', ribbonOn(over, { path: instep, wide: strap.wide, thick: strap.thick, pieces: 30 }))),
    ],
    Mage_Shoe_Ironshod_Sole: [onFoot(clothOf('rubber', soleOf(plan, sole))), onHeel(clothOf('rubber', heelOf(plan)))],
    Mage_Shoe_Ironshod_Steel: [
      onFoot(clothOf('steel', shellOn(over, { from: front, lift: cap.lift, rows: cap.rows }))),
      onHeel(clothOf('steel', heelBand(plan, counter))),
      onFoot(emblem('steel', buckle(), spotOver(over, { along: strap.ankle, turn: clasp.turn }, strap.thick * 0.8), { size: clasp.size, deep: clasp.deep })),
      onFoot(emblem('steel', buckle(), spotOver(over, instep((clasp.turn / strap.turn + 1) / 2), strap.thick * 0.8), { size: clasp.size, deep: clasp.deep })),
      ...steps(studs.each).slice(0, -1).map((share: number): Fitted => {
        const turn: number = share * 360 - 180;
        return onFoot(stud('steel', spotOver(over, { along: toplineAt(plan.topline, turn) + studs.under, turn }, plan.flare(-0.6)), studs.radius, studs.tall));
      }),
      ...steps(studs.row).map((share: number): Fitted => onFoot(stud('steel', spotOver(over, { along: 14.2, turn: (share - 0.5) * 130 }, 0), studs.radius * 0.9, studs.tall))),
    ],
  };
}
