import { Color, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { outermost, radians, smooth, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { stud } from './mage-notions.ts';
import { mirrored, need, sheet, spotOn, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Armour = Exclude<ArmourMaterial, 'cloth'>;
type Course = readonly [edge: number, sweep: number, ease: number, span: number];
type Pattern = readonly Course[];
type Surface = 'steel' | 'links' | 'lining' | 'strap';
type HandRow = readonly [station: number, width: number, height: number];

const MM: number = 0.001;
const FIT = {
  depth: 0.14, weave: 4.2, mail: 1.7, clearance: 1.5, lining: 2, arc: 24, full: 32, wrap: 180,
  arm: { y: 1453, z: -68, radius: 74, neck: 169, bicep: 215, gather: 9, turn: 246, fall: 316, taper: 10, inside: 11, pivot: 227, crown: 58 },
  wrist: { y: 1451, z: -79, offset: 16, elbow: 485, hand: 642, angle: -12, width: 55, start: 489, end: 636, taper: 18 },
  sleeve: { elbow: 414, cuff: 481, seam: 524, release: 592, taper: 0.175 },
  buckle: { start: 427, tuck: 463, end: 645, out: 670, ease: 0.82, lip: 4, roll: 2.5 },
  hand: { base: 705, end: 753, half: 35, centre: -65, trim: 13, height: 1445, fold: 649, palm: 684, thickness: 23, bend: 17, tuck: 15, roll: 3 },
} as const;

const COLOUR = {
  steel: '#878781', overlap: '#777671', rivet: '#94938c', iron: '#5c5b55',
  hide: '#4a3628', waxed: '#3d3026', cloth: '#555047', edge: '#342920',
} as const;

const SHOULDER = {
  lining: [[172, -23, 1, 60], [177, -21, 2, 74], [188, -13, 2, 82], [200, -6, 2, 85], [211, 1, 1, 85]],
  cap: [
    [183, -26, 3, 61], [186, -26, 5, 72], [192, -24, 6, 83], [198, -19, 7, 90],
    [206, -11, 7, 92], [216, -4, 7, 92], [224, 4, 7, 91], [230, 10, 7, 89], [232, 10, 6, 86],
  ],
  middle: [[219, 9, 2, 85], [230, 9, 2.5, 88], [239, 10, 4, 88], [247, 11, 5, 87], [255, 12, 6, 86], [257, 12, 5, 83]],
  last: [[244, 11, 1, 83], [254, 12, 1.5, 85], [264, 12, 2, 85], [274, 13, 3, 83], [282, 13, 4, 78], [285, 12, 3, 73]],
  mail: [
    [174, -25, 1, 68], [182, -19, 2, 81], [191, -10, 2, 92], [203, -6, 2, 104],
    [219, -3, 3, 124], [233, 1, 3, 139], [249, 5, 3, 151], [264, 7, 4, 162],
    [280, 9, 4, 168], [296, 10, 4, 172], [311, 10, 4, 175], [326, 9, 3, 177], [332, 9, 2, 177],
  ],
  hide: [
    [173, -24, 1, 58], [181, -21, 2, 72], [187, -15, 2, 78], [196, -9, 3, 82],
    [207, -2, 3, 83], [217, 4, 3, 83], [227, 9, 3, 81], [233, 12, 3, 76], [236, 13, 1, 69],
  ],
  pins: { across: 0.84, cap: 0.68, middle: 0.72, last: 0.5 },
} as const;

const FOREARM = {
  sleeve: [
    [474, -7, 0.5, 180], [477, -7, 1, 180], [481, -7, 1.5, 180], [487, -7, 2, 180],
    [500, -7, 2, 180], [513, -5, 2, 180], [527, -4, 2, 180], [542, -3, 2, 180],
    [558, -2, 2, 180], [574, -1, 2, 180], [590, 0, 2, 180], [606, 1, 2, 180],
    [620, 2, 1.5, 180], [632, 2, 1.5, 180], [641, 2, 1, 180], [647, 2, 0.5, 180],
  ],
  cuff: [[611, -3, 3, 180], [614, -3, 4, 180], [621, -2, 3, 180], [634, -1, 2.5, 180], [644, 2, 2, 180], [652, 3, 1, 180]],
  fastening: [[612, 0, 2, 180], [614, 0, 3.5, 180], [626, 0, 3.5, 180], [628, 0, 2, 180]],
  pins: { elbow: 0.23, wrist: 0.73, side: 0.49, cuff: 0.55 },
  rivet: { radius: 3.3, height: 1.9 },
} as const;

const HAND = {
  back: [[654, 19, 38], [659, 22, 39], [670, 23, 39], [682, 24, 40], [696, 27, 41], [707, 27, 42], [714, 25, 41], [718, 21, 39]],
  glove: [[634, 33, 37], [644, 33, 36], [656, 32, 35], [667, 31, 34], [680, 31, 34], [693, 33, 35], [707, 36, 36], [719, 37, 37], [727, 36, 36], [735, 33, 32], [739, 30, 27]],
  steelBend: 0.32, leatherBend: 0.8, curve: 0.6, sweep: 7, sink: 5, columns: 16, joint: 694, top: 1472,
} as const;

function part(cut: ClothPart, color: string, anchor?: Vector3): Ornament {
  return { cut, color: new Color(color), ...(anchor === undefined ? {} : { pin: anchor }) };
}

function ends(rows: Grid): Grid {
  return [0, -1].map((index: number): Vector3[] => rows.map((row: readonly Vector3[]): Vector3 => need(row.at(index), 'arm seam')));
}

function centre(x: number, shoulder: boolean): Vector3 {
  const { arm, wrist } = FIT;
  const z: number = shoulder ? arm.z : wrist.z + wrist.offset * smooth(wrist.elbow, wrist.hand, x);
  return new Vector3(x, shoulder ? arm.y : wrist.y, z).multiplyScalar(MM);
}

function clearance(x: number, shoulder: boolean): number {
  const { arm, wrist } = FIT;
  if (shoulder) return arm.radius - arm.gather * smooth(arm.neck, arm.bicep, x) - arm.taper * smooth(arm.turn, arm.fall, x);
  return wrist.width - wrist.taper * smooth(wrist.start, wrist.end, x);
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
  at.x -= side * MM * (hand.tuck + corner * hand.trim) * smooth(hand.base, hand.end, x);
  const roof: number = hand.height + hand.thickness - hand.bend * corner;
  const excess: number = Math.max(0, at.y / MM - roof);
  at.y -= MM * (excess - hand.roll * Math.tanh(excess / hand.roll)) * smooth(hand.fold, hand.palm, x);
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

function cover(parts: Ornament[], grid: Grid, inside: Grid, closed: boolean, surface: Surface, colour: string, anchor?: Vector3): Cloth {
  const cloth: Cloth = { grid, facing: 1 };
  parts.push(part(sheet(surface, cloth, surface === 'links' ? FIT.mail : FIT.weave), colour, anchor));
  const edgeColour: string = surface === 'steel' || surface === 'links' ? COLOUR.iron : COLOUR.edge;
  const boundary = (over: Grid, under: Grid, edge: number): void => {
    const lip: Grid = [need(over.at(edge), 'outer lip'), need(under.at(edge), 'inner lip')];
    parts.push(part(sheet(surface, { grid: lip, facing: edge === 0 ? -1 : 1 }, FIT.weave), edgeColour, anchor));
  };
  boundary(grid, inside, 0);
  boundary(grid, inside, -1);
  if (!closed) {
    const outer: Grid = ends(grid);
    const inner: Grid = ends(inside);
    boundary(inner, outer, 0);
    boundary(inner, outer, -1);
  }
  return cloth;
}

function shell(parts: Ornament[], soup: Soup, shoulder: boolean, pattern: Pattern, surface: Surface, colour: string, anchor?: Vector3): Cloth {
  const closed: boolean = pattern.every((course: Course): boolean => course[3] === FIT.wrap);
  const arc: readonly number[] = steps(closed ? FIT.full : FIT.arc);
  const inside: Vector3[][] = [];
  const grid: Grid = pattern.map(([edge, sweep, ease, span]: Course): Vector3[] => {
    const row: Vector3[] = [];
    inside.push(row);
    return arc.map((t: number): Vector3 => {
      const side: number = 2 * t - 1;
      const curve: number = Math.cos(radians(span * side));
      const x: number = edge + sweep * (closed ? curve : Math.max(0, curve));
      const origin: Vector3 = centre(x, shoulder);
      const angle: number = radians(span * side + (shoulder ? 0 : FIT.wrist.angle));
      const direction: Vector3 = new Vector3(0, Math.cos(angle), -Math.sin(angle));
      const distance: number = outermost(soup, origin, direction, FIT.depth);
      const inset: number = shoulder ? FIT.arm.inside * Math.max(0, -direction.y) : 0;
      const minimum: number = (clearance(x, shoulder) - inset) * MM;
      const radius: number = Math.max(minimum, distance + FIT.clearance * MM);
      row.push(origin.clone().addScaledVector(direction, (distance > 0 ? distance : minimum) - FIT.lining * MM));
      return origin.addScaledVector(direction, radius + MM * ease);
    });
  });
  return cover(parts, grid, inside, closed, surface, colour, anchor);
}

function rivets(parts: Ornament[], cloth: Cloth, run: number, side: number, anchor?: Vector3): void {
  const { radius, height } = FOREARM.rivet;
  const columns: number = need(cloth.grid[0], 'rivet row').length - 1;
  for (const across of [-side, side]) {
    const spot: Spot = spotOn(cloth, { row: run * (cloth.grid.length - 1), column: (1 + across) * columns / 2 });
    parts.push(part(stud('steel', spot, radius * MM, height * MM), COLOUR.rivet, anchor ?? spot.at));
  }
}

function shoulderCap(soup: Soup, kind: Armour): Ornament[] {
  const parts: Ornament[] = [];
  const { lining, cap, middle, last, mail, hide, pins } = SHOULDER;
  switch (kind) {
    case 'plate': {
      const pivot: Vector3 = centre(FIT.arm.pivot, true);
      pivot.y += FIT.arm.crown * MM;
      shell(parts, soup, true, lining, 'lining', COLOUR.cloth);
      const lame = (pattern: Pattern, colour: string, pin: number): void => {
        const plate: Cloth = shell(parts, soup, true, pattern, 'steel', colour, pivot);
        rivets(parts, plate, pin, pins.across, pivot);
      };
      lame(last, COLOUR.overlap, pins.last);
      lame(middle, COLOUR.steel, pins.middle);
      lame(cap, COLOUR.steel, pins.cap);
      break;
    }
    case 'mail':
      shell(parts, soup, true, mail, 'links', COLOUR.overlap);
      break;
    case 'leather':
      shell(parts, soup, true, hide, 'strap', COLOUR.hide);
      break;
  }
  return parts;
}

function glove(parts: Ornament[], plate: boolean): void {
  const { sweep, columns, sink, joint, top, curve } = HAND;
  const pattern: readonly HandRow[] = plate ? HAND.back : HAND.glove;
  const fall: number = plate ? HAND.steelBend : HAND.leatherBend;
  const inside: Vector3[][] = [];
  const grid: Grid = pattern.map(([station, width, height]: HandRow): Vector3[] => {
    const row: Vector3[] = [];
    inside.push(row);
    return steps(columns).map((s: number): Vector3 => {
      const side: number = 2 * s - 1;
      const bend: number = side * side;
      const arch: number = height * (1 - fall * bend * (curve + (1 - curve) * bend));
      const origin = new Vector3(station - sweep * bend, FIT.hand.height, FIT.hand.centre).multiplyScalar(MM);
      const radial = new Vector3(0, arch, -side * width);
      row.push(origin.clone().addScaledVector(radial, MM * (1 - sink / radial.length())));
      return origin.addScaledVector(radial, MM);
    });
  });
  const anchor: Vector3 | undefined = plate ? new Vector3(joint, top, FIT.hand.centre).multiplyScalar(MM) : undefined;
  cover(parts, grid, inside, false, plate ? 'steel' : 'strap', plate ? COLOUR.steel : COLOUR.hide, anchor);
}

function bracer(soup: Soup, kind: Armour, warden: boolean): Ornament[] {
  const parts: Ornament[] = [];
  const { sleeve, cuff, fastening, pins } = FOREARM;
  switch (kind) {
    case 'plate': {
      const tube: Cloth = shell(parts, soup, false, sleeve, 'steel', COLOUR.steel);
      rivets(parts, tube, pins.elbow, pins.side);
      rivets(parts, tube, pins.wrist, pins.side);
      const wrist: Cloth = shell(parts, soup, false, cuff, 'steel', COLOUR.overlap);
      rivets(parts, wrist, pins.cuff, pins.side);
      break;
    }
    case 'mail':
      shell(parts, soup, false, sleeve, 'links', COLOUR.overlap);
      shell(parts, soup, false, fastening, 'strap', COLOUR.hide);
      break;
    case 'leather':
      shell(parts, soup, false, sleeve, 'strap', warden ? COLOUR.waxed : COLOUR.hide);
      shell(parts, soup, false, warden ? cuff : fastening, 'strap', warden ? COLOUR.hide : COLOUR.waxed);
      break;
  }
  glove(parts, false);
  if (kind === 'plate') glove(parts, true);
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
