import { Vector3 } from 'three';
import { radians, smooth } from './mage-cloth-shape.ts';
import { maidBand } from './mage-caps.ts';
import { bow, frill, piping, placedOn, stud } from './mage-notions.ts';
import { belt, hemmed, lined, mix, onField, raised, slab, spotOn, steps, type Bodice, type Cloth, type Place, type Spot } from './mage-tailor.ts';
import { tailoredSkirt, waistLining, welt } from './mage-uniform-trim.ts';
import { acrossBy, cloth, cutBodice, cutSleeve, frontRow, napeRow, onBody, onBoth, onSkirt, pathOn, strip, UNIFORM, type Figure, type Stitched, type Uniform } from './mage-uniforms.ts';

const MAID = {
  apex: 1.119,
  scoop: 0.047,
  sleeve: { length: 0.092, rows: 9, puff: 0.015, gathers: 12, gather: 0.0018 },
  skirt: { rows: 12, columns: 108, folds: 15, top: 0.002, flare: 0.069, bend: 1.15, fold: 0.011 },
  bib: { side: 0.36, middle: 1.108, high: 1.138, across: 10, along: 26, lift: 0.0031 },
  strap: { front: 0.36, shoulder: 0.46, back: 0.42, wide: 0.085, along: 36, lift: 0.0043, frill: [0.13, 0.86] },
  apron: { half: 58, low: 0.83, round: 0.26 },
  cuff: 0.84,
  stays: { base: 1.049, top: 1.106, count: 3, narrow: 0.016, wide: 0.031, radius: 0.0024, lift: 0.0057, eye: 0.0045, clearance: 0.0052, along: 8 },
  waistBow: { wide: 0.046, tall: 0.014, deep: 0.009, tilt: 0.12, tail: 0.052 },
  inset: { side: 0.048, low: 0.925, radius: 0.0016, lift: 0.0064 },
} as const;

function lacing(bodice: Bodice): readonly Stitched[] {
  const { base, top, count, narrow, wide, radius, lift, eye, clearance, along } = MAID.stays;
  const onBib = (share: number, side: number): Spot => {
    const row: number = frontRow(bodice, mix(base, top, share));
    return spotOn(bodice, { row, column: acrossBy(bodice, row, mix(narrow, wide, share) * Math.abs(side)) });
  };
  const ties = steps(count).slice(1).flatMap((high: number, row: number): readonly Stitched[] => [-1, 1].map((direction: number, index: number): Stitched => {
    const over: boolean = row % 2 === index;
    const lace: readonly Vector3[] = steps(along).map((t: number): Vector3 => {
      const side: number = (2 * t - 1) * direction;
      const point: Spot = onBib(high - (1 - t) / count, side);
      const strung: Vector3 = raised(point, lift + (over ? clearance * Math.sin(Math.PI * t) : 0));
      return strung.setX(Math.sign(side) * strung.x);
    });
    return onBody(piping('satin', lace, radius));
  }));
  const eyelets = steps(count).map((share: number): Stitched => {
    const spot: Spot = onBib(share, 1);
    return onBoth(stud('satin', { at: raised(spot, lift), normal: spot.normal }, eye, radius * 1.5));
  });
  return [...ties, ...eyelets];
}

function wave(angle: number, folds: number): number {
  return 0.72 * Math.cos(radians(angle * folds)) + 0.28 * Math.cos(radians(angle * (folds - 3) + 40));
}

export function maid(figure: Figure): Uniform {
  const { torso, neck, hair } = figure;
  const { apex, scoop, sleeve, skirt, bib, strap, apron, cuff } = MAID;
  const bodice: Bodice = cutBodice(figure, {
    open: (height: number): number => (height <= apex ? 0 : scoop * Math.sqrt((height - apex) / (1.165 - apex))),
    neckline: [new Vector3(0.056, 1.2, 0.055), new Vector3(0.06, 1.243, 0.02), new Vector3(0.062, 1.262, -0.022), new Vector3(0.056, 1.245, -0.056), new Vector3(0.036, 1.218, -0.066), new Vector3(0, 1.202, -0.067)],
  });
  const { columns, down, over } = bodice.plan;
  const last: number = down * 2 + over;
  const arm: Cloth = cutSleeve(figure, bodice, {
    length: sleeve.length,
    rows: sleeve.rows,
    full: (along: number, turn: number): number => Math.sin(Math.PI * along) ** 0.75 * (sleeve.puff + sleeve.gather * Math.cos(Math.PI * 2 * sleeve.gathers * turn)),
  });
  const swing: Cloth = tailoredSkirt(torso, {
    top: UNIFORM.skirt,
    hem: UNIFORM.hem + 0.006,
    rows: skirt.rows,
    columns: skirt.columns,
    start: -180,
    room: (angle: number, low: number): number => mix(skirt.top, skirt.flare, low ** skirt.bend) + skirt.fold * low * wave(angle, skirt.folds),
  }, { sides: 0.032, front: 0.014 });
  const neckRows: readonly number[] = [...steps(4).map((share: number): number => mix(frontRow(bodice, apex) + 0.02, down, share)), ...steps(24).slice(1).map((share: number): number => mix(down, napeRow(bodice), share))];
  const strapAt = (v: number): Place => {
    const share: number = v < 0.5 ? mix(strap.front, strap.shoulder, smooth(0.16, 0.5, v)) : mix(strap.shoulder, strap.back, smooth(0.5, 0.84, v));
    return { row: v * last, column: share * columns };
  };
  const deep: number = ((UNIFORM.skirt - apron.low) / (UNIFORM.skirt - UNIFORM.hem)) * skirt.rows;
  const apronAt = (u: number, v: number): Place => {
    const wide: number = 2 * u - 1;
    return { row: v * deep * (1 - apron.round * Math.abs(wide) ** 2.6), column: skirt.columns * (0.5 + (wide * apron.half * mix(0.8, 1, smooth(0, 0.5, v))) / 360) };
  };
  const apronEdge: readonly Place[] = [...steps(9).map((v: number): Place => apronAt(0, v)), ...steps(20).slice(1, -1).map((u: number): Place => apronAt(u, 1)), ...steps(9).map((v: number): Place => apronAt(1, 1 - v))];
  const hemLine: readonly Spot[] = steps(skirt.columns).map((share: number): Spot => {
    const { at }: Spot = spotOn(swing, { row: skirt.rows - 0.6, column: share * skirt.columns });
    const outward: Vector3 = new Vector3(at.x, 0, at.z - torso.plan.middle).normalize();
    return { at: raised({ at, normal: outward }, -0.005), normal: outward };
  });
  const middle: number = (UNIFORM.waist.high + UNIFORM.waist.low) / 2;
  const back: Spot = { at: onField(torso, 180, middle, 0.01), normal: new Vector3(0, 0, -1) };
  const bowSeat: Spot = { at: onField(torso, 0, middle, 0.016), normal: new Vector3(0, 0, 1) };
  const { inset, waistBow } = MAID;
  const throat: Spot = { at: onField(neck, 0, 1.2775, 0.003), normal: new Vector3(0, 0, 1) };
  return {
    Mage_Uniform_Maid_Dress: [onBoth(cloth(bodice)), onBoth(cloth(arm)), onSkirt(cloth(waistLining(torso))), onSkirt(cloth(hemmed(swing, 0.003)))],
    Mage_Uniform_Maid_Apron: [
      onBoth(cloth(slab(bodice, (u: number, v: number): Place => ({ row: v * frontRow(bodice, mix(bib.middle, bib.high, smooth(0, 1, u))), column: u * bib.side * columns }), { across: bib.across, along: bib.along, lift: bib.lift }))),
      onBoth(cloth(slab(bodice, (u: number, v: number): Place => ({ row: strapAt(v).row, column: strapAt(v).column + (u - 0.5) * strap.wide * columns }), { across: 1, along: strap.along, lift: strap.lift }))),
      onBoth(lined(cloth(frill(pathOn(bodice, steps(strap.along).map((share: number): Place => strapAt(mix(strap.frill[0], strap.frill[1], share)))), -1, { width: 0.025, waves: 18, swing: 0.0038, lift: strap.lift + 0.0002, stand: 0.008, rows: 2, taper: 0.2 })))),
      onBoth(cloth(frill(pathOn(bodice, neckRows.map((row: number): Place => ({ row, column: 0 }))), 1, { width: 0.0085, waves: 16, swing: 0.0014, lift: 0.0006, stand: 0.0012, rows: 1 }))),
      onBoth(cloth(strip(arm, [cuff * sleeve.rows, sleeve.rows], [0, over], over, 0.0026))),
      onBoth(cloth(frill(pathOn(arm, steps(over).map((share: number): Place => ({ row: sleeve.rows, column: share * over }))), -1, { width: 0.013, waves: 10, swing: 0.0024, lift: 0.0014, stand: 0.003, rows: 1 }))),
      onBody(cloth(belt(torso, { ...UNIFORM.waist, lift: 0.0072, columns: 48 }))),
      onSkirt(cloth(slab(swing, apronAt, { across: 34, along: 10, lift: 0.0052 }))),
      onSkirt(cloth(frill(pathOn(swing, apronEdge), -1, { width: 0.018, waves: 26, swing: 0.0036, lift: 0.0054, stand: 0.003, rows: 2, taper: 0.06 }))),
      onSkirt(cloth(frill(hemLine, -1, { width: 0.03, waves: 38, swing: 0.0044, lift: 0, stand: 0.004, rows: 2 }))),
      { part: bow('cloth', placedOn(back, new Vector3(0, 1, 0)), { wide: 0.085, tall: 0.032, deep: 0.02, tilt: 0.12, tail: 0.16 }), hold: back.at },
      onBody(cloth(belt(neck, { high: 1.2845, low: 1.2725, lift: 0.0016, columns: 30 }))),
    ],
    Mage_Uniform_Maid_Ribbon: [
      { part: bow('satin', placedOn(throat, new Vector3(0, 1, 0)), { wide: 0.028, tall: 0.012, deep: 0.007, tilt: 0.1, tail: 0.032 }), hold: throat.at },
      { part: bow('satin', placedOn(bowSeat, new Vector3(0, 1, 0)), waistBow), hold: bowSeat.at },
      ...lacing(bodice),
      onSkirt(welt('satin', swing, 36, (u: number): Place => apronAt(mix(inset.side, 1 - inset.side, u), inset.low), inset.lift, inset.radius)),
    ],
    Mage_Uniform_Maid_Cap: maidBand(hair),
  };
}
