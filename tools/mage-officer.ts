import { Shape, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { anchor, peakedCap } from './mage-caps.ts';
import { emblem, frill, piping, stud } from './mage-notions.ts';
import { belt, hemmed, mix, onField, raised, sheet, slab, spotOn, steps, type Bodice, type Cloth, type Place, type Spot } from './mage-tailor.ts';
import { tailoredSkirt, waistLining, welt } from './mage-uniform-trim.ts';
import { acrossBy, cloth, collarOf, cutBodice, cutSleeve, frontRow, napeRow, onBody, onBoth, onSkirt, spotNear, strip, UNIFORM, type Collar, type Figure, type Stitched, type Uniform } from './mage-uniforms.ts';

const OFFICER = {
  apex: 1.086,
  open: 0.04,
  chest: 1.165,
  shirt: { lift: 0.0026, columns: 5, room: 0.009, side: [0.45, 1.1], low: [1.095, 1.125], high: [1.185, 1.215] },
  tie: { low: 1.07, wide: 0.0165, thin: 0.0078, band: 0.0062, lift: 0.0034, knot: { size: 0.0125, deep: 0.006 } },
  sleeve: { length: 0.098, rows: 8, room: 0.0028, flare: 0.004, rings: [0.72, 0.86], ring: 0.055 },
  skirt: { rows: 10, pleats: 22, perPleat: 6, top: 0.002, flare: 0.046, bend: 1.05, depth: 0.014 },
  band: [0.865, 0.945],
  braid: { radius: 0.0016, drop: 0.028, lift: 0.0054, reach: 0.83, start: 0.61, end: 0.21, above: 0.11 },
  seal: { size: 0.019, deep: 0.0016, lift: 0.0054 },
  lapel: { end: 0.42, wide: 0.05 },
  collar: { start: 0.34, wide: 0.032 },
  buttons: { heights: [1.118, 1.09, 1.064], out: 0.034, radius: 0.0062, tall: 0.0042 },
  board: { row: 0.47, column: 0.97, long: 0.036, wide: 0.021, deep: 0.004, lift: 0.0022, fringe: 0.022 },
  ribbon: { at: new Vector3(0.098, 1.15, 0.13), size: 0.0145 },
} as const;

function pleat(angle: number): number {
  const share: number = ((((angle * OFFICER.skirt.pleats) / 360) % 1) + 1) % 1;
  return share < 0.8 ? share / 0.8 : (1 - share) / 0.2;
}

function board(): Shape {
  const shape: Shape = new Shape();
  shape.moveTo(-0.5, -0.9);
  shape.lineTo(0.5, -0.9);
  shape.lineTo(0.5, 0.35);
  shape.absellipse(0, 0.35, 0.5, 0.6, 0, Math.PI, false);
  shape.lineTo(-0.5, -0.9);
  return shape;
}

function plate(wide: number, tall: number): Shape {
  const shape: Shape = new Shape();
  shape.moveTo(-wide, -tall);
  for (const [x, y] of [[wide, -tall], [wide, tall], [-wide, tall]] as const) shape.lineTo(x, y);
  return shape;
}

function knotShape(): Shape {
  const shape: Shape = new Shape();
  shape.moveTo(-0.55, -0.75);
  for (const [x, y] of [[0.55, -0.75], [0.95, 0.6], [0.6, 0.85], [-0.6, 0.85], [-0.95, 0.6]] as const) shape.lineTo(x, y);
  return shape;
}

function openAt(height: number): number {
  const { apex, open, chest } = OFFICER;
  return height <= apex ? 0 : (open * (height - apex)) / (chest - apex);
}

export function roomy(at: Vector3): Vector3 {
  const { room, side, low, high } = OFFICER.shirt;
  const open: number = openAt(at.y);
  if (at.z <= 0 || open === 0) return at;
  return at.clone().setZ(at.z + room * (1 - smooth(...side, Math.abs(at.x) / open)) * smooth(...low, at.y) * (1 - smooth(...high, at.y)));
}

function shirtOf(figure: Figure): Cloth {
  const { lift, columns } = OFFICER.shirt;
  const whole: Bodice = cutBodice(figure, {
    open: (): number => 0,
    neckline: [new Vector3(0.002, 1.2, 0.075), new Vector3(0.012, 1.24, 0.03), new Vector3(0.03, 1.262, 0.004), new Vector3(0.036, 1.274, -0.026), new Vector3(0.026, 1.27, -0.052), new Vector3(0, 1.264, -0.06)],
  }, { lift });
  return { grid: whole.grid.slice(0, napeRow(whole) + 1).map((line: readonly Vector3[]): readonly Vector3[] => line.slice(0, columns + 1).map(roomy)), facing: whole.facing };
}

export function officer(figure: Figure): Uniform {
  const { torso } = figure;
  const { apex, tie, sleeve, skirt, band, lapel, collar, buttons, board: shoulder, ribbon } = OFFICER;
  const jacket: Bodice = cutBodice(figure, {
    open: openAt,
    neckline: [new Vector3(0.047, 1.215, 0.04), new Vector3(0.053, 1.252, 0.004), new Vector3(0.052, 1.266, -0.027), new Vector3(0.038, 1.262, -0.054), new Vector3(0, 1.252, -0.061)],
  }, { lift: 0.0052, waist: 1.018 });
  const { down, over } = jacket.plan;
  const shirt: Cloth = shirtOf(figure);
  const arm: Cloth = cutSleeve(figure, jacket, { length: sleeve.length, rows: sleeve.rows, full: (along: number): number => sleeve.room + sleeve.flare * along });
  const columns: number = skirt.pleats * skirt.perPleat;
  const swing: Cloth = tailoredSkirt(torso, {
    top: UNIFORM.skirt,
    hem: UNIFORM.hem,
    rows: skirt.rows,
    columns,
    start: -180,
    room: (angle: number, low: number): number => mix(skirt.top, skirt.flare, low ** skirt.bend) + skirt.depth * smooth(0, 0.35, low) * (pleat(angle) - 0.5),
  }, { sides: 0.019, front: 0.008 });
  const [apexRow, nape] = [frontRow(jacket, apex), napeRow(jacket)];
  const front: Collar = collarOf(jacket, { from: apexRow - 0.8, to: mix(apexRow, nape, lapel.end), along: 11, lift: 0.0036, width: (v: number): number => 0.005 + (lapel.wide - 0.005) * smooth(0, 1.05, v) });
  const round: Collar = collarOf(jacket, { from: mix(apexRow, nape, collar.start), to: nape, along: 16, lift: 0.005, width: (v: number): number => mix(collar.wide * 0.62, collar.wide, smooth(0, 0.2, v)) });
  const throat: number = shirt.grid.findIndex((line: readonly Vector3[], row: number): boolean => row > down && (line[0]?.x ?? 0) > tie.band / 2);
  const lowest: number = ((tie.low - UNIFORM.bodice) / (OFFICER.chest - UNIFORM.bodice)) * down;
  const blade = (u: number, v: number): Place => {
    const row: number = mix(lowest, throat, v);
    return { row, column: acrossBy(shirt, row, u * mix(tie.wide, tie.thin, v)) };
  };
  const loop = (u: number, v: number): Place => {
    const row: number = mix(throat - 1, shirt.grid.length - 2, v);
    return { row, column: acrossBy(shirt, row, u * tie.band) };
  };
  const knot: Spot = { ...spotOn(shirt, { row: throat - 0.6, column: 0 }), normal: new Vector3(0, 0.45, 1).normalize() };
  const studs: readonly Stitched[] = buttons.heights.map((height: number): Stitched => {
    const row: number = frontRow(jacket, height);
    return onBoth(stud('brass', spotOn(jacket, { row, column: acrossBy(jacket, row, buttons.out) }), buttons.radius, buttons.tall));
  });
  const seat: Spot = spotOn(jacket, { row: down + shoulder.row * over, column: shoulder.column * jacket.plan.columns });
  const outward: Vector3 = new Vector3(1, -0.32, 0).normalize();
  const upward: Spot = { at: raised(seat, shoulder.lift), normal: seat.normal.clone().addScaledVector(outward, -seat.normal.dot(outward)).normalize() };
  const forward: Vector3 = upward.normal.clone().cross(outward).normalize();
  const rim: readonly Spot[] = steps(18).map((share: number): Spot => {
    const turn: number = mix(-0.62, 0.62, share) * Math.PI;
    const way: Vector3 = outward.clone().multiplyScalar(Math.cos(turn) * shoulder.long * 0.94).addScaledVector(forward, Math.sin(turn) * shoulder.wide * 0.98);
    return { at: raised(upward, shoulder.deep * 0.4).add(way), normal: way.clone().normalize() };
  });
  const clasp: Spot = { at: onField(torso, 0, (UNIFORM.waist.high + UNIFORM.waist.low) / 2, 0.0068), normal: new Vector3(0, 0, 1) };
  const bar: Spot = spotNear(jacket, ribbon.at);
  const { braid, seal } = OFFICER;
  const cord = (t: number): Place => ({
    row: down + over * mix(braid.above, braid.end, t) - braid.drop * down * Math.sin(Math.PI * t) / (jacket.plan.pit - jacket.plan.waist),
    column: jacket.plan.columns * mix(braid.start, braid.reach, t),
  });
  const cap = peakedCap();
  return {
    Mage_Uniform_Officer_Jacket: [
      onBoth(cloth(jacket)),
      onSkirt(cloth(waistLining(torso))),
      ...anchor().map((shape: Shape): Stitched => onBody(emblem('cloth', shape, clasp, seal))),
      onBoth(cloth(hemmed(arm, 0.003))),
      onBoth(cloth(front.cloth)),
      onBoth(cloth(round.cloth)),
      onSkirt(cloth(strip(swing, [band[0] * skirt.rows, band[1] * skirt.rows], [0, columns], columns, 0.0014))),
    ],
    Mage_Uniform_Officer_White: [
      onBoth(cloth(shirt)),
      onSkirt(cloth(hemmed(swing, 0.003))),
      onBody(cloth(belt(torso, { high: UNIFORM.waist.high - 0.002, low: UNIFORM.waist.low + 0.002, lift: 0.006, columns: 48 }))),
    ],
    Mage_Uniform_Officer_Tie: [
      onBoth(sheet('satin', slab(shirt, blade, { across: 2, along: 14, lift: tie.lift }), UNIFORM.weave)),
      onBoth(sheet('satin', slab(shirt, loop, { across: 1, along: 24, lift: tie.lift * 0.7 }), UNIFORM.weave)),
      onBody(emblem('satin', knotShape(), knot, { size: tie.knot.size, deep: tie.knot.deep, lift: tie.lift * 0.6 })),
    ],
    Mage_Uniform_Officer_Brass: [
      ...studs,
      onBody(emblem('brass', plate(0.5, 0.42), clasp, { size: 0.036, deep: 0.004 })),
    ],
    Mage_Uniform_Officer_Braid: [
      onBoth(emblem('braid', board(), upward, { size: shoulder.long, deep: shoulder.deep, up: outward })),
      onBoth(sheet('braid', frill(rim, -1, { width: shoulder.fringe, waves: 22, swing: 0.0011, lift: 0, stand: 0.003, rows: 2 }), UNIFORM.weave)),
      ...sleeve.rings.map((share: number): Stitched => onBoth(sheet('braid', strip(arm, [share * sleeve.rows, (share + sleeve.ring) * sleeve.rows], [0, over], over, 0.0018), UNIFORM.weave))),
      onBoth(piping('braid', front.edge.slice(2), 0.0012)),
      onBoth(piping('braid', round.edge, 0.0012)),
      onSkirt(welt('braid', swing, columns, (t: number): Place => ({ row: band[0] * skirt.rows, column: t * columns }), 0.002, braid.radius)),
      onBody(welt('braid', jacket, 18, cord, braid.lift, braid.radius)),
    ],
    Mage_Uniform_Officer_Ribbons: [onBody(emblem('satin', plate(1, 0.34), bar, { size: ribbon.size, deep: 0.0026 }))],
    Mage_Uniform_Officer_Cap: cap.white,
    Mage_Uniform_Officer_Cap_Band: cap.navy,
    Mage_Uniform_Officer_Cap_Visor: cap.patent,
    Mage_Uniform_Officer_Cap_Brass: cap.brass,
  };
}
