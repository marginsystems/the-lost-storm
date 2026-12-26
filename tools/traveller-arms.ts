import { Color, OctahedronGeometry, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { outermost, radians, smooth, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { carved, placedOn, stud } from './mage-notions.ts';
import { mirrored, need, raised, sheet, spotOn, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Armour = Exclude<ArmourMaterial, 'cloth'>;
type Row = readonly [edge: number, sweep: number, height: number, ridge: number];
type Pattern = readonly Row[];
type Touch = (along: number, across: number) => Spot;

const MM: number = 0.001;
const FIT = {
  depth: 0.14, weave: 4.2, mail: 1.7, crest: 1.16, clearance: 1.5, lining: 2, arc: 24, full: 32, wrap: 180,
  arm: { y: 1453, z: -68, radius: 78, neck: 169, bicep: 215, gather: 11, turn: 246, fall: 308, taper: 9, pivot: 227, crown: 58 },
  wrist: { y: 1451, z: -79, offset: 16, elbow: 485, hand: 642, angle: -12, width: 67, start: 469, end: 625, taper: 25, seam: 617, turn: 650, lip: 3 },
  sleeve: { elbow: 425, cuff: 502, seam: 524, release: 592, taper: 0.13 },
  buckle: { start: 466, tuck: 490, end: 646, out: 667, ease: 0.82, lip: 4, roll: 2.5 },
  hand: { base: 705, end: 753, half: 35, centre: -65, trim: 14, height: 1445 },
} as const;

const COLOUR = {
  gold: '#dbad69', brass: '#966137', iron: '#566e85', silver: '#9ab4c4', storm: '#4be4e4',
  midnight: '#192938', shade: '#293e52', oxblood: '#753b2a', dark: '#362423', saddle: '#975434',
} as const;

const SHOULDER = {
  overlap: 5, seat: [[155, -12, 4, 2], [168, -13, 7, 2], [177, -11, 10, 3], [194, -9, 8, 2], [210, -5, 6, 2], [224, 0, 4, 3]],
  binding: { at: 0.38, width: 0.029, lift: 1.8 },
  plate: {
    span: 99, cap: [[174, -26, 16, 14], [185, -21, 25, 18], [194, -10, 31, 18], [206, 5, 32, 17], [215, 17, 30, 16], [225, 24, 28, 14], [235, 31, 26, 13]],
    crest: { span: 0.69, swept: 0.19, height: 21, back: 7, steps: 22, foot: 0.6, profile: [[0.117, -0.05], [0.159, 0.82], [0.181, 1], [0.219, 0.91], [0.30, 0.34], [0.41, -0.055]] },
    first: [[214, 29, 12, 7], [229, 30, 17, 9], [244, 31, 20, 10], [256, 34, 20, 11], [267, 35, 18, 10]],
    second: [[248, 33, 6, 4], [261, 34, 9, 5], [275, 35, 12, 6], [289, 36, 12, 7], [300, 36, 10, 6]],
  },
  mail: {
    span: 94, cap: [[180, -28, 11, 10], [185, -18, 17, 13], [193, -1, 23, 14], [201, 10, 24, 13], [213, 16, 24, 11], [227, 22, 20, 10]],
    skirt: [[213, 22, 4, 2], [233, 22, 9, 4], [250, 23, 9, 4], [265, 25, 8, 3], [280, 27, 8, 3], [296, 30, 6, 2]],
    points: 4, drop: 11, hem: 250, bottom: 296,
  },
  leather: {
    span: 90, cap: [[171, -23, 10, 6], [182, -15, 14, 9], [191, -4, 16, 10], [200, 4, 16, 10], [214, 16, 15, 9], [226, 25, 13, 8]],
    skirt: [[213, 21, 3, 1], [227, 24, 5, 2], [241, 25, 6, 2], [253, 27, 5, 2]],
    strap: { middle: 0.45, lean: 0.21, width: 0.107, rise: 3.1, edge: 0.061, stitch: 0.012, seam: 4, pins: [-0.64, 0, 0.64] },
  },
  pin: { x: 0.70, u: 0.81, size: 4.9, rise: 3.3 },
  clasp: { x: 0.46, u: -0.58, size: 14 },
  edge: { at: 0.08, width: 0.028, lift: 2.4 },
} as const;

const VAMBRACE = {
  cuff: [470, 475, 485, 497, 509, 518, 527, 535, 543, 551, 560, 571, 582, 595, 604, 614, 625, 634, 642, 650],
  bands: [0.068, 0.92], broad: 0.043, thin: 0.01, rise: 2.6, rim: 0.052,
  plate: [[490, -10, 5, 2], [502, -9, 7, 3], [515, -6, 7, 4], [526, -2, 7, 5], [537, 2, 7, 6], [548, 6, 7, 6], [558, 9, 7, 6], [567, 12, 7, 6], [576, 15, 7, 5], [586, 18, 7, 5], [596, 20, 8, 4]],
  lame: [[564, 17, 4, 1], [581, 19, 4, 1], [599, 20, 5, 2], [613, 20, 6, 2], [628, 17, 5, 2]],
  leather: [[496, -9, 5, 1], [508, -6, 6, 2], [520, -3, 6, 2], [532, 0, 6, 3], [544, 3, 6, 3], [555, 6, 6, 3], [565, 8, 6, 3], [575, 9, 6, 2], [584, 11, 6, 2], [593, 13, 6, 1], [603, 15, 6, 1]],
  span: { plate: 76, leather: 68, mail: 46, lame: 83 },
  pin: { along: [0.13, 0.71], u: 0.84, size: 4, rise: 2.6 },
  clasp: { x: 0.53, u: 0, size: 10, stud: 6.5 },
  flute: { start: 0.058, length: 0.37, spread: 0.59, fold: 0.32, wide: 0.094, depth: 2.8, count: 10 },
  knuckle: { from: 674, to: 733, point: 9, wide: 22, flare: 9, roof: 38, relief: 5, ridge: 5, across: 10, down: 6, sink: 2 },
} as const;

const BORDER = {
  profile: [[-1, -0.45], [-0.65, 0.82], [0.61, 1], [1, -0.45]],
  edge: 0.92, line: 0.79, width: 0.052, fine: 0.017, depth: 2.5, tracing: 1.7,
  wing: { high: 0.67, sweep: 0.41, width: 0.031, end: 0.87, flare: 1.2, tail: 0.12, bevel: 0.081, inset: 0.9 },
  bezel: { layers: [[1.23, -6], [1.26, 0], [1.15, 2.8], [0.87, 3.4], [0.82, 1.2]], long: 1.45, height: 7 },
} as const;

function part(cut: ClothPart, color: string, anchor?: Vector3): Ornament {
  return { cut, color: new Color(color), ...(anchor === undefined ? {} : { pin: anchor }) };
}

function facet(grid: Grid, material: string, color: string): Ornament {
  return part(sheet(material, { grid, facing: 1 }, FIT.weave), color);
}

function ends(rows: Grid): Grid {
  return [0, -1].map((index: number): Vector3[] => rows.map((row: readonly Vector3[]): Vector3 => need(row.at(index), 'shoulder seam')));
}

function centre(x: number, shoulder: boolean): Vector3 {
  const { arm, wrist } = FIT;
  const z: number = shoulder ? arm.z : wrist.z + wrist.offset * smooth(wrist.elbow, wrist.hand, x);
  return new Vector3(x, shoulder ? arm.y : wrist.y, z).multiplyScalar(MM);
}

function clearance(x: number, shoulder: boolean): number {
  const { arm, wrist } = FIT;
  if (shoulder) return arm.radius - arm.gather * smooth(arm.neck, arm.bicep, x) - arm.taper * smooth(arm.turn, arm.fall, x);
  return wrist.width - wrist.taper * smooth(wrist.start, wrist.end, x) + wrist.lip * smooth(wrist.seam, wrist.turn, x);
}

export function fitShortSleeve(point: Vector3): Vector3 {
  const { elbow, cuff, seam, release, taper } = FIT.sleeve;
  const x: number = Math.abs(point.x) / MM;
  const fold: number = taper * smooth(elbow, cuff, x) * (1 - smooth(seam, release, x));
  return point.clone().lerp(centre(x, false).setX(point.x), fold);
}

export function fitBracer(point: Vector3): Vector3 {
  const { hand, buckle } = FIT;
  const x: number = Math.abs(point.x) / MM;
  const side: number = Math.sign(point.x);
  const corner: number = smooth(0, hand.half, Math.abs(point.z / MM - hand.centre));
  const at: Vector3 = point.clone();
  at.x -= side * MM * corner * hand.trim * smooth(hand.base, hand.end, x);
  const amount: number = smooth(buckle.start, buckle.tuck, x) * (1 - smooth(buckle.end, buckle.out, x));
  if (amount === 0) return at;
  const centreLine: Vector3 = centre(x, false).setX(point.x);
  const delta = at.clone().sub(centreLine);
  const length: number = delta.length() / MM;
  const cap: number = clearance(x, false) - buckle.lip;
  const trimmed: number = Math.min(length, cap + buckle.roll * Math.tanh((length - cap) / buckle.roll));
  const radius: number = Math.max(0, trimmed - Math.min(buckle.lip, trimmed * (1 - buckle.ease)));
  return at.lerp(centreLine.addScaledVector(delta.normalize(), MM * radius), amount);
}

function shell(parts: Ornament[], soup: Soup, shoulder: boolean, pattern: Pattern, span: number, material: string, colour: string): Touch {
  const closed: boolean = span === FIT.wrap;
  const arc: readonly number[] = steps(closed ? FIT.full : FIT.arc);
  const inside: Vector3[][] = [];
  const grid: Grid = pattern.map(([edge, sweep, height, ridge]: Row): Vector3[] => {
    const row: Vector3[] = [];
    inside.push(row);
    return arc.map((t: number): Vector3 => {
      const side: number = 2 * t - 1;
      const peak: number = 1 - Math.abs(side) ** FIT.crest;
      const { points, drop, hem, bottom } = SHOULDER.mail;
      const scallop: number = shoulder && material === 'links' ? drop * smooth(hem, bottom, edge) * Math.sin(points * Math.PI * t) ** 2 : 0;
      const x: number = edge + sweep * peak + scallop;
      const origin: Vector3 = centre(x, shoulder);
      const angle: number = radians(span * side + (shoulder ? 0 : FIT.wrist.angle));
      const direction: Vector3 = new Vector3(0, Math.cos(angle), -Math.sin(angle));
      const distance: number = outermost(soup, origin, direction, FIT.depth);
      const minimum: number = clearance(x, shoulder) * MM;
      const radius: number = Math.max(minimum, distance + FIT.clearance * MM);
      row.push(origin.clone().addScaledVector(direction, (distance > 0 ? distance : minimum) - FIT.lining * MM));
      return origin.addScaledVector(direction, radius + MM * (height + ridge * peak));
    });
  });
  const cloth: Cloth = { grid, facing: 1 };
  parts.push(part(sheet(material, cloth, material === 'links' ? FIT.mail : FIT.weave), colour));
  const boundary = (over: Grid, under: Grid, edge: number): void => {
    const lip: Grid = [need(over.at(edge), 'outer lip'), need(under.at(edge), 'inner lip')];
    parts.push(part(sheet(material, { grid: lip, facing: edge === 0 ? -1 : 1 }, FIT.weave), COLOUR.midnight));
  };
  boundary(grid, inside, 0);
  boundary(grid, inside, -1);
  if (!closed) {
    const outer: Grid = ends(grid);
    const inner: Grid = ends(inside);
    boundary(inner, outer, 0);
    boundary(inner, outer, -1);
  }
  return (along: number, across: number): Spot => spotOn(cloth, {
    row: along * (pattern.length - 1),
    column: closed && across === 1 ? 0 : (across + 1) * (arc.length - 1) / 2,
  });
}

function stripe(on: Touch, path: (side: number) => number, width: number, lift: number, color: string, extent: number = 1, material: string = 'trim'): Ornament {
  const grid: Grid = BORDER.profile.map(([along, depth]): Vector3[] => steps(extent === 1 ? FIT.full : FIT.arc).map((t: number): Vector3 => {
    const side: number = (t * 2 - 1) * extent;
    return raised(on(path(side) + along * width, side), depth * lift * MM);
  }));
  return facet(grid, material, color);
}

function edged(on: Touch, trim: string, double: boolean): Ornament[] {
  const { edge, line, width, fine, depth, tracing } = BORDER;
  const pieces: Ornament[] = [stripe(on, (): number => edge, width, depth, trim)];
  if (double) pieces.push(stripe(on, (): number => line, fine, tracing, COLOUR.brass));
  return pieces;
}

function wing(on: Touch, color: string): Ornament[] {
  const { high, sweep, width, end, flare, tail, bevel, inset } = BORDER.wing;
  const ridge = (side: number): number => high - sweep * Math.abs(side) ** flare;
  return [
    stripe(on, (side: number): number => ridge(side) - tail / 2, bevel, inset, COLOUR.midnight, end),
    stripe(on, ridge, width, BORDER.depth, color, end),
    stripe(on, (side: number): number => ridge(side) - tail, BORDER.fine, BORDER.tracing, COLOUR.brass, end),
  ];
}

function splints(on: Touch, color: string): Ornament[] {
  const { start, length, spread, fold, wide, depth, count } = VAMBRACE.flute;
  return [-1, 1].map((sign: number): Ornament => {
    const grid: Grid = steps(count).map((t: number): Vector3[] => BORDER.profile.map(([edge, height]): Vector3 => {
      const run: number = start + length * t;
      const side: number = sign * (spread - fold * smooth(0, 1, t)) + edge * wide * Math.sin(Math.PI * t);
      return raised(on(run, side), MM * height * depth * Math.sin(Math.PI * t));
    }));
    return facet(grid, 'trim', color);
  });
}

function knuckles(soup: Soup, kind: Armour, warden: boolean): Ornament[] {
  const { from, to, wide, flare, point, roof, relief, ridge, across, down, sink } = VAMBRACE.knuckle;
  const up: Vector3 = new Vector3(0, 1, 0);
  const grid: Grid = steps(down).map((t: number): Vector3[] => steps(across).map((s: number): Vector3 => {
    const side: number = s * 2 - 1;
    const tip: number = 1 - Math.abs(side);
    const x: number = from + (to - from) * t + point * tip;
    const fromHand: Vector3 = new Vector3(x, FIT.hand.height, FIT.hand.centre - side * (wide + t * flare)).multiplyScalar(MM);
    const surface: number = outermost(soup, fromHand, up, FIT.depth);
    const clear: number = Math.max(roof * MM, surface);
    const arch: number = Math.sin(t * Math.PI);
    const height: number = (relief * (1 - side * side) + ridge * tip) * arch - sink * (1 - arch * tip);
    return fromHand.addScaledVector(up, clear + MM * height);
  }));
  const face: Cloth = { grid, facing: 1 };
  const on = (t: number, side: number): Spot => spotOn(face, { row: t * down, column: (side + 1) * across / 2 });
  const back: ClothPart = sheet(kind === 'leather' ? 'strap' : 'steel', face, FIT.weave);
  const color: string = kind === 'leather' ? warden ? COLOUR.midnight : COLOUR.oxblood : COLOUR.iron;
  return [part(back, color), ...edged(on, kind === 'plate' ? COLOUR.gold : COLOUR.brass, false)];
}

function pin(on: Touch, run: number, at: number, radius: number, rise: number): Ornament {
  const spot: Spot = on(run, at);
  return part(stud('trim', spot, radius * MM, rise * MM), COLOUR.gold, spot.at);
}

function crest(on: Touch): Ornament[] {
  const { span, swept, height, back, steps: count, foot, profile } = SHOULDER.plate.crest;
  const courses: Grid = profile.map(([along, level]): Vector3[] => steps(count).map((t: number): Vector3 => {
    const side: number = 2 * t - 1;
    const at: Vector3 = on(along, side * span).at;
    const out: Vector3 = at.clone().sub(centre(at.x / MM, true)).normalize();
    const lift: number = level * Math.max(0, 1 - Math.abs(side - swept) / (1 - Math.sign(side - swept) * swept));
    at.x -= back * lift * MM;
    return at.addScaledVector(out, (height * lift - foot) * MM);
  }));
  return [
    facet(courses.slice(0, 2), 'steel', COLOUR.shade),
    facet(courses.slice(1, 4), 'trim', COLOUR.gold),
    facet(courses.slice(3), 'steel', COLOUR.iron),
  ];
}

function harness(on: Touch): Ornament[] {
  const { middle, lean, width, rise, edge, stitch, seam, pins } = SHOULDER.leather.strap;
  const path = (side: number): number => middle + lean * side;
  const pieces: Ornament[] = [stripe(on, path, width, rise, COLOUR.dark, 1, 'strap')];
  for (const offset of [-edge, edge]) pieces.push(stripe(on, (side: number): number => path(side) + offset, stitch, seam, COLOUR.saddle, 1, 'strap'));
  for (const side of pins) {
    const spot: Spot = on(path(side), side);
    const seat: Spot = { at: raised(spot, rise * MM), normal: spot.normal };
    pieces.push(part(stud('trim', seat, SHOULDER.pin.size * MM, SHOULDER.pin.rise * MM), COLOUR.gold));
  }
  return pieces;
}

function setting(on: Touch, x: number, u: number, size: number): Ornament[] {
  const { layers, long, height } = BORDER.bezel;
  const spot: Spot = on(x, u);
  const axis: Vector3 = new Vector3(1, 0, 0);
  const frame = placedOn(spot, axis);
  const grid: Grid = layers.map(([radius, z]): Vector3[] => steps(4).map((t: number): Vector3 => {
    const angle: number = t * 2 * Math.PI;
    return new Vector3(radius * size * Math.cos(angle), radius * size * long * Math.sin(angle), z).multiplyScalar(MM).applyMatrix4(frame);
  }));
  const crystal: OctahedronGeometry = new OctahedronGeometry(1).scale(size * MM, size * long * MM, height * MM);
  const stone: ClothPart = carved(crystal, 'jewel', frame);
  const normals: number[] = [];
  const facets = crystal.getAttribute('normal');
  for (let i: number = 0; i < facets.count; i += 1) normals.push(...new Vector3().fromBufferAttribute(facets, i).transformDirection(frame).toArray());
  return [
    part(sheet('trim', { grid, facing: -1 }, FIT.weave), COLOUR.gold, spot.at),
    part({ ...stone, normals }, COLOUR.storm, spot.at),
  ];
}

function shoulderCap(soup: Soup, kind: Armour): Ornament[] {
  const parts: Ornament[] = [];
  const { plate, mail, leather, clasp, overlap } = SHOULDER;
  const layer = (pattern: Pattern, span: number, material: string, colour: string): Touch => shell(parts, soup, true, pattern, span, material, colour);
  const yoke: Touch = layer(SHOULDER.seat, SHOULDER[kind].span - overlap, kind === 'leather' ? 'strap' : 'steel', kind === 'leather' ? COLOUR.oxblood : COLOUR.shade);
  const binding = SHOULDER.binding;
  parts.push(stripe(yoke, (): number => binding.at, binding.width, binding.lift, kind === 'mail' ? COLOUR.silver : COLOUR.brass));
  const flexible: number = parts.length;
  const attach = (on: Touch, trim: string, double: boolean): void => {
    const { x, u, size, rise } = SHOULDER.pin;
    parts.push(...edged(on, trim, double));
    if (double) {
      const { at, width, lift } = SHOULDER.edge;
      parts.push(stripe(on, (): number => at, width, lift, trim));
    }
    for (const side of [-u, u]) parts.push(pin(on, x, side, size, rise));
  };
  switch (kind) {
    case 'plate': {
      attach(layer(plate.second, plate.span - 2 * overlap, 'steel', COLOUR.shade), COLOUR.silver, false);
      attach(layer(plate.first, plate.span - overlap, 'steel', COLOUR.iron), COLOUR.gold, false);
      const cap: Touch = layer(plate.cap, plate.span, 'steel', COLOUR.iron);
      attach(cap, COLOUR.gold, true);
      parts.push(...crest(cap), ...wing(cap, COLOUR.gold), ...setting(cap, clasp.x, clasp.u, clasp.size));
      break;
    }
    case 'mail': {
      attach(layer(mail.skirt, mail.span - overlap, 'links', COLOUR.silver), COLOUR.brass, false);
      const cap: Touch = layer(mail.cap, mail.span, 'steel', COLOUR.shade);
      attach(cap, COLOUR.silver, true);
      parts.push(...wing(cap, COLOUR.silver));
      break;
    }
    case 'leather': {
      attach(layer(leather.skirt, leather.span - overlap, 'strap', COLOUR.dark), COLOUR.brass, false);
      const cap: Touch = layer(leather.cap, leather.span, 'strap', COLOUR.oxblood);
      attach(cap, COLOUR.brass, true);
      parts.push(...harness(cap));
      break;
    }
  }
  const pivot: Vector3 = centre(FIT.arm.pivot, true);
  pivot.y += FIT.arm.crown * MM;
  return parts.map((piece: Ornament, i: number): Ornament => i < flexible ? piece : { cut: piece.cut, color: piece.color, pin: pivot });
}

function bracer(soup: Soup, kind: Armour, warden: boolean): Ornament[] {
  const parts: Ornament[] = [];
  const { cuff, bands, broad, thin, rise, rim, plate, lame, leather, span, clasp } = VAMBRACE;
  const layer = (pattern: Pattern, arc: number, material: string, colour: string): Touch => shell(parts, soup, false, pattern, arc, material, colour);
  const band: Touch = layer(cuff.map((x: number): Row => [x, 0, FIT.lining, 0]), FIT.wrap, kind === 'mail' ? 'links' : 'strap', kind === 'mail' ? COLOUR.silver : COLOUR.dark);
  for (const x of bands) {
    parts.push(stripe(band, (): number => x, broad, rise, COLOUR.oxblood, 1, 'strap'));
    for (const side of [-rim, rim]) parts.push(stripe(band, (): number => x + side, thin, rise, COLOUR.brass));
  }
  const terminal: Touch = layer(lame, span.lame, kind === 'leather' ? 'strap' : 'steel', kind === 'leather' ? COLOUR.dark : COLOUR.shade);
  parts.push(...edged(terminal, kind === 'leather' ? COLOUR.brass : COLOUR.silver, false));
  const panel: Touch = kind === 'leather'
    ? layer(leather, span.leather, 'strap', warden ? COLOUR.midnight : COLOUR.oxblood)
    : layer(plate, span[kind], 'steel', COLOUR.iron);
  parts.push(...edged(panel, kind === 'mail' ? COLOUR.silver : COLOUR.gold, true));
  parts.push(...splints(panel, kind === 'leather' ? COLOUR.brass : COLOUR.silver));
  parts.push(...wing(panel, kind === 'leather' && !warden ? COLOUR.brass : COLOUR.gold));
  const { along, u, size, rise: height } = VAMBRACE.pin;
  for (const x of along) for (const side of [-u, u]) parts.push(pin(panel, x, side, size, height));
  parts.push(...setting(panel, clasp.x, clasp.u, warden || kind === 'plate' ? clasp.size : clasp.stud));
  parts.push(...knuckles(soup, kind, warden));
  return parts;
}

export function armCraft(name: string, soup: Soup, kind: ArmourMaterial): Ornament[] {
  const shoulder: boolean = name === 'Ranger_Arms';
  if (!shoulder && name !== 'Ranger_Bracers' && name !== 'Warden_Bracers') throw new Error(`Unknown arm garment ${name}`);
  if (kind === 'cloth') return [];
  const root: Vector3 = centre(shoulder ? FIT.arm.bicep : FIT.wrist.end, shoulder);
  if (outermost(soup, root, new Vector3(0, 1, 0), FIT.depth) === 0) throw new Error(`Cannot locate sleeve in ${name}`);
  const pieces: Ornament[] = shoulder ? shoulderCap(soup, kind) : bracer(soup, kind, name === 'Warden_Bracers');
  const opposite = pieces.map(({ cut, color, pin: at }: Ornament): Ornament => {
    const reverse: ClothPart = mirrored(cut);
    return at === undefined ? { cut: reverse, color } : { cut: reverse, color, pin: new Vector3(-at.x, at.y, at.z) };
  });
  return [...pieces, ...opposite];
}
