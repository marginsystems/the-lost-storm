import { Vector3 } from 'three';
import type { ToePlan } from './mage-foot.ts';
import { eased } from './mage-foot.ts';
import { SLIM } from './mage-heel-styles.ts';
import { heelOf, onFoot, onHeel, soleOf, type Fitted, type FootPlace, type Pair } from './mage-heels.ts';
import type { BareLeg } from './mage-leg-run.ts';
import { bow, placedOn, stud } from './mage-notions.ts';
import { edgeOf } from './mage-ankle-boots.ts';
import { bootOf, clothOf, cordOn, overLeg, ribbonOn, spotOver, type BootPlan, type Over } from './mage-shoe-kit.ts';

const DANCER: ToePlan = { long: 0.051, half: 0.0212, high: 0.0322, low: 0.0052, spring: 0.0026, taper: 0.52, blunt: 0.38 };

const HUSHFOOT = {
  plan: { toe: DANCER, heel: SLIM, breast: 3.2, topline: [14, 13.4, 11.5, 9, 7, 5.5, 4.9] } satisfies BootPlan,
  rim: 0.0011,
  ribbon: { wide: 0.0098, thick: 0.0011, pieces: 96, from: -84, turns: 624, along: [9.2, 4.2, 0.9, -2, -4.7, -7.3, -9.4, -9.9], apart: 0.0009 },
  bow: { along: -9.8, wide: 0.026, tall: 0.0105, deep: 0.009, tilt: 0.1, tail: 0.05, lift: 0.0016 },
  gem: { along: 14.45, bezel: 0.0046, rim: 0.0016, radius: 0.0034, tall: 0.003 },
} as const;

export function hushfootHeels(leg: BareLeg): Pair {
  const { plan, rim, ribbon, bow: knot, gem } = HUSHFOOT;
  const over: Over = overLeg(leg, plan.toe, { shaft: 0.003 });
  const wound = (side: 1 | -1): ((share: number) => FootPlace) => (share: number): FootPlace => ({ along: eased(ribbon.along, share * (ribbon.along.length - 1), (along: number): number => along), turn: side * (ribbon.from + ribbon.turns * share) });
  const tied: Vector3 = new Vector3(0, 1, 0.001);
  return {
    Mage_Shoe_Hushfoot: [
      onFoot(clothOf('satin', bootOf(over, plan))),
      onFoot(clothOf('satin', soleOf(plan))),
      onHeel(clothOf('satin', heelOf(plan))),
      ...([1, -1] as const).map((side: 1 | -1): Fitted => onFoot(clothOf('satin', ribbonOn(over, { path: wound(side), wide: ribbon.wide, thick: ribbon.thick, pieces: ribbon.pieces, lift: side > 0 ? 0 : ribbon.apart })))),
      onFoot(bow('satin', placedOn(spotOver(over, { along: knot.along, turn: 180 }, ribbon.thick), tied, knot.lift), knot)),
    ],
    Mage_Shoe_Hushfoot_Gold: [
      onFoot(cordOn(over, 'brass', edgeOf(plan.topline), rim, { closed: true })),
      onFoot(stud('brass', spotOver(over, { along: gem.along, turn: 0 }, 0), gem.bezel, gem.rim * 1.8)),
    ],
    Mage_Shoe_Hushfoot_Gem: [onFoot(stud('gem', spotOver(over, { along: gem.along, turn: 0 }, gem.rim), gem.radius, gem.tall))],
  };
}
