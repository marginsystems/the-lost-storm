import { Shape, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { nurseCap } from './mage-caps.ts';
import { emblem, heart, piping, stud } from './mage-notions.ts';
import { belt, hemmed, mix, onField, slab, spotOn, steps, type Bodice, type Cloth, type Place, type Spot } from './mage-tailor.ts';
import { tailoredSkirt, waistLining, welt } from './mage-uniform-trim.ts';
import { cloth, collarOf, cutBodice, cutSleeve, frontRow, frontSpot, napeRow, onBody, onBoth, onSkirt, spotNear, strip, UNIFORM, type Collar, type Figure, type Stitched, type Uniform } from './mage-uniforms.ts';

const NURSE = {
  apex: 1.112,
  open: 0.034,
  sleeve: { length: 0.071, rows: 7, room: 0.003, flare: 0.007, cuff: 0.76 },
  skirt: { rows: 11, columns: 72, top: 0.002, flare: 0.034, bend: 1.25 },
  hem: 0.945,
  seam: { radius: 0.00145, lift: 0.001, waist: 0.33, side: 0.84, column: 7, placket: 4, hem: 10 },
  keeper: { height: 0.006, size: 0.034, depth: 0.004, heart: 0.018 },
  lapel: { end: 0.4, wide: 0.036 },
  collar: { start: 0.36, wide: 0.031 },
  buttons: { high: 1.098, low: 1.066, count: 2, radius: 0.0052, tall: 0.0032 },
  lower: [0.16, 0.305],
  badge: { at: new Vector3(0.084, 1.152, 0.14), size: 0.021 },
} as const;

export function buckle(): Shape {
  const frame: Shape = new Shape();
  frame.moveTo(-0.6, -0.5);
  for (const [x, y] of [[0.6, -0.5], [0.6, 0.5], [-0.6, 0.5]] as const) frame.lineTo(x, y);
  const gap: Shape = new Shape();
  gap.moveTo(-0.38, -0.3);
  for (const [x, y] of [[-0.38, 0.3], [0.38, 0.3], [0.38, -0.3]] as const) gap.lineTo(x, y);
  frame.holes.push(gap);
  return frame;
}

export function nurse(figure: Figure): Uniform {
  const { torso } = figure;
  const { apex, open, sleeve, skirt, hem, lapel, collar, buttons, lower, badge, seam, keeper } = NURSE;
  const bodice: Bodice = cutBodice(figure, {
    open: (height: number): number => (height <= apex ? 0 : (open * (height - apex)) / (1.165 - apex)),
    neckline: [new Vector3(0.042, 1.215, 0.04), new Vector3(0.049, 1.252, 0.004), new Vector3(0.049, 1.266, -0.027), new Vector3(0.036, 1.262, -0.054), new Vector3(0, 1.252, -0.061)],
  });
  const { over } = bodice.plan;
  const arm: Cloth = cutSleeve(figure, bodice, { length: sleeve.length, rows: sleeve.rows, full: (along: number): number => sleeve.room + sleeve.flare * along });
  const line: Cloth = tailoredSkirt(torso, {
    top: UNIFORM.skirt,
    hem: UNIFORM.hem,
    rows: skirt.rows,
    columns: skirt.columns,
    start: -180,
    room: (_: number, low: number): number => mix(skirt.top, skirt.flare, low ** skirt.bend),
  }, { sides: 0.021, front: 0.007 });
  const [apexRow, nape] = [frontRow(bodice, apex), napeRow(bodice)];
  const turn = mix(apexRow, nape, lapel.end);
  const front: Collar = collarOf(bodice, { from: apexRow - 0.6, to: turn, along: 10, lift: 0.0034, width: (v: number): number => 0.004 + (lapel.wide - 0.004) * smooth(0, 0.95, v) });
  const round: Collar = collarOf(bodice, { from: mix(apexRow, nape, collar.start), to: nape, along: 16, lift: 0.0046, width: (v: number): number => mix(collar.wide * 0.7, collar.wide, smooth(0, 0.24, v)) });
  const middle: number = skirt.columns / 2;
  const knobs: readonly Stitched[] = steps(buttons.count).map((share: number): Stitched => onBody(stud('cloth', frontSpot(bodice, frontRow(bodice, mix(buttons.high, buttons.low, share))), buttons.radius, buttons.tall + 0.0022)));
  const lowKnobs: readonly Stitched[] = lower.map((share: number): Stitched => onSkirt(stud('cloth', spotOn(line, { row: share * skirt.rows, column: middle }), buttons.radius, buttons.tall + 0.0022)));
  const chest: Spot = spotNear(bodice, badge.at);
  const clasp: Spot = { at: onField(torso, 0, (UNIFORM.waist.high + UNIFORM.waist.low) / 2, 0.0066), normal: new Vector3(0, 0, 1) };
  const dart = (t: number): Place => ({ row: mix(frontRow(bodice, UNIFORM.waist.high - 0.008), apexRow + 2, t), column: bodice.plan.columns * mix(seam.waist, seam.side, t ** 2.1) });
  const lineAt = (side: number, t: number): Place => ({ row: seam.hem * t, column: middle + side * seam.column });
  const cap = nurseCap();
  return {
    Mage_Uniform_Nurse_Dress: [
      onBoth(cloth(bodice)),
      onBoth(cloth(hemmed(arm, 0.003))),
      onBoth(cloth(front.cloth)),
      onBoth(cloth(round.cloth)),
      onBoth(cloth(slab(bodice, (u: number, v: number): Place => ({ row: v * (apexRow - 0.3), column: 0.55 * u }), { across: 2, along: bodice.plan.down, lift: 0.0018 }))),
      onSkirt(cloth(hemmed(line, 0.003))),
      onSkirt(cloth(slab(line, (u: number, v: number): Place => ({ row: v * seam.placket, column: middle + (u - 0.5) * 2.6 }), { across: 4, along: seam.placket, lift: 0.0018 }))),
      onBody(stud('cloth', clasp, keeper.size / 2, keeper.height)),
    ],
    Mage_Uniform_Nurse_Trim: [
      onSkirt(cloth(waistLining(torso))),
      onBoth(piping('cloth', front.edge, 0.0015)),
      onBoth(piping('cloth', round.edge, 0.0015)),
      onBoth(cloth(strip(arm, [sleeve.cuff * sleeve.rows, sleeve.rows], [0, over], over, 0.0026))),
      onBody(cloth(belt(torso, { high: UNIFORM.waist.high - 0.004, low: UNIFORM.waist.low + 0.004, lift: 0.0056, columns: 48 }))),
      onSkirt(cloth(strip(line, [skirt.rows * hem, skirt.rows], [0, skirt.columns], skirt.columns, 0.0022))),
      onBody(emblem('cloth', heart(), clasp, { size: keeper.heart, deep: keeper.depth, lift: keeper.height })),
      onBoth(welt('cloth', bodice, 9, dart, seam.lift, seam.radius)),
      ...[-1, 1].map((side: number): Stitched => onSkirt(welt('cloth', line, seam.hem, (t: number): Place => lineAt(side, t), 0.0018, seam.radius))),
      onSkirt(welt('cloth', line, skirt.columns, (t: number): Place => ({ row: seam.hem, column: skirt.columns * t }), 0.0022, seam.radius)),
      ...knobs,
      ...lowKnobs,
      onBody(emblem('cloth', heart(), chest, { size: badge.size, deep: 0.003 })),
    ],
    Mage_Uniform_Nurse_Cap: cap.white,
    Mage_Uniform_Nurse_Cap_Mark: cap.rose,
  };
}
