import { Vector3 } from 'three';
import { radians, smooth } from './mage-cloth-shape.ts';
import { pillbox, wings } from './mage-caps.ts';
import { bow, emblem, piping, placedOn, stud } from './mage-notions.ts';
import { buckle } from './mage-nurse.ts';
import { belt, hemmed, mix, onField, sheet, skirtOf, steps, type Bodice, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import { cloth, collarOf, cutBodice, cutSleeve, frontRow, frontSpot, napeRow, onBody, onBoth, onSkirt, spotNear, strip, UNIFORM, type Collar, type Figure, type Stitched, type Uniform } from './mage-uniforms.ts';

const STEWARD = {
  apex: 1.1,
  open: 0.036,
  sleeve: { length: 0.086, rows: 7, room: 0.0024, flare: 0.004, cuff: 0.7 },
  skirt: { rows: 11, columns: 72, top: 0.002, flare: 0.026, bend: 1 },
  collar: { wide: 0.03, lift: 0.0042 },
  buttons: { heights: [1.0765, 1.0605], radius: 0.0058, tall: 0.0042 },
  pin: { at: new Vector3(0.09, 1.15, 0.135), size: 0.023 },
  scarf: { high: 1.291, low: 1.262, shoulder: { rise: 0.0088, from: 0.2, to: 0.96 }, rows: 8, folds: 3, lift: 0.0044, fold: 0.0016, columns: 36, turns: 3, knot: 48 },
  stripe: [0.9, 0.935],
} as const;

function scarfOf(figure: Figure): Cloth {
  const { high, low, shoulder, rows, folds, lift, fold, columns, turns } = STEWARD.scarf;
  const grid: Grid = steps(rows).map((down: number): readonly Vector3[] => steps(columns).map((share: number): Vector3 => {
    const angle: number = share * 360;
    const edge: number = low + shoulder.rise * smooth(shoulder.from, shoulder.to, Math.abs(Math.sin(radians(angle))));
    const round: number = Math.sin(Math.PI * down) ** 0.6;
    const crease: number = Math.sin(Math.PI * 2 * (down * folds + share * turns));
    return onField(figure.neck, angle, mix(high, edge, down), 0.0004 + round * (lift + fold * crease));
  }));
  return { grid, facing: 1 };
}

export function steward(figure: Figure): Uniform {
  const { torso, neck } = figure;
  const { apex, open, sleeve, skirt, collar, buttons, pin, scarf, stripe } = STEWARD;
  const bodice: Bodice = cutBodice(figure, {
    open: (height: number): number => (height <= apex ? 0 : (open * (height - apex)) / (1.165 - apex)),
    neckline: [new Vector3(0.045, 1.215, 0.04), new Vector3(0.052, 1.252, 0.004), new Vector3(0.052, 1.265, -0.027), new Vector3(0.038, 1.26, -0.054), new Vector3(0, 1.25, -0.061)],
  });
  const { over } = bodice.plan;
  const arm: Cloth = cutSleeve(figure, bodice, { length: sleeve.length, rows: sleeve.rows, full: (along: number): number => sleeve.room + sleeve.flare * along });
  const slim: Cloth = skirtOf(torso, {
    top: UNIFORM.skirt,
    hem: UNIFORM.hem,
    rows: skirt.rows,
    columns: skirt.columns,
    start: -180,
    room: (_: number, low: number): number => mix(skirt.top, skirt.flare, low ** skirt.bend),
  });
  const [apexRow, nape] = [frontRow(bodice, apex), napeRow(bodice)];
  const shawl: Collar = collarOf(bodice, { from: apexRow - 0.4, to: nape, along: 26, lift: collar.lift, width: (v: number): number => 0.004 + (collar.wide - 0.004) * smooth(0, 0.3, v) });
  const badge: Spot = spotNear(bodice, pin.at);
  const clasp: Spot = { at: onField(torso, 0, (UNIFORM.waist.high + UNIFORM.waist.low) / 2, 0.0066), normal: new Vector3(0, 0, 1) };
  const tied: Vector3 = onField(neck, scarf.knot, (scarf.high + scarf.low) / 2 - 0.003, 0.0085);
  const knot: Spot = { at: tied, normal: new Vector3(Math.sin((scarf.knot * Math.PI) / 180), 0.25, Math.cos((scarf.knot * Math.PI) / 180)).normalize() };
  const knobs: readonly Stitched[] = buttons.heights.map((height: number): Stitched => onBody(stud('brass', frontSpot(bodice, frontRow(bodice, height)), buttons.radius, buttons.tall)));
  const cap = pillbox();
  return {
    Mage_Uniform_Steward_Suit: [
      onBoth(cloth(bodice)),
      onBoth(cloth(hemmed(arm, 0.003))),
      onSkirt(cloth(hemmed(slim, 0.003))),
      onBody(cloth(belt(torso, { high: UNIFORM.waist.high - 0.003, low: UNIFORM.waist.low + 0.003, lift: 0.0056, columns: 48 }))),
    ],
    Mage_Uniform_Steward_White: [
      onBoth(cloth(shawl.cloth)),
      onBoth(cloth(strip(arm, [sleeve.cuff * sleeve.rows, sleeve.rows], [0, over], over, 0.003))),
      onSkirt(cloth(strip(slim, [stripe[0] * skirt.rows, stripe[1] * skirt.rows], [0, skirt.columns], skirt.columns, 0.0012))),
    ],
    Mage_Uniform_Steward_Scarf: [
      onBody(sheet('satin', scarfOf(figure), UNIFORM.weave)),
      { part: bow('satin', placedOn(knot, new Vector3(0, 1, 0)), { wide: 0.03, tall: 0.014, deep: 0.01, tilt: 0.25, tail: 0.075 }), hold: knot.at },
    ],
    Mage_Uniform_Steward_Brass: [
      ...knobs,
      onBody(emblem('brass', buckle(), clasp, { size: 0.034, deep: 0.004 })),
      onBody(emblem('brass', wings(), badge, { size: pin.size, deep: 0.003 })),
      onBoth(piping('brass', shawl.edge, 0.0012)),
    ],
    Mage_Uniform_Steward_Cap: cap.blue,
    Mage_Uniform_Steward_Cap_White: cap.white,
    Mage_Uniform_Steward_Cap_Brass: cap.brass,
  };
}
