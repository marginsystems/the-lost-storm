import { Color, OctahedronGeometry, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { outermost, radians, smooth, within, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { carved, placedOn, stud } from './mage-notions.ts';
import { mirrored, mix, raised, sheet, spotOn, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Fit = (turn: number, along: number, lift: number) => Vector3;
type Face = (side: number, down: number, wall: boolean) => Vector3;
type Edge = readonly [middle: number, outer: number];
type Finish = readonly [material: string, color: string];

interface Guard {
  readonly from: Edge;
  readonly to: Edge;
  readonly half: readonly [start: number, end: number];
  readonly thick: number;
  readonly crest: number;
  readonly roll?: number;
  readonly flank?: number;
  readonly turn?: number;
  readonly steps: readonly [across: number, down: number];
}

const MM: number = 0.001;
const FIT = {
  axis: 91, trouser: -43, boot: -65, toe: 39, reach: 170, width: 230, top: 1100,
  repeats: 5, mail: 1.6, sink: -0.9, turn: 180, rivet: 4.6, arch: 0.62, corners: 4, glint: 1.8,
  band: { segments: 48, height: 27, lift: 4.3, dip: 9, keeper: 132, width: 12, rows: 5, pad: 2.1, studs: [149, 188] },
  clasp: { size: 14, bevel: 0.71, stone: 0.62, depth: 0.4, rise: 0.22 },
  cap: { wide: 69, deep: 96, narrow: 63, lower: 94, curve: 2.24, wall: 11, knee: 444, turnIn: 18, high: 527, badge: [0, 415, 7], clear: 5 },
  shin: { foot: 147, ankle: 191, widest: 327, neck: 406, span: [60, 74, 62], depth: [81, 92, 82], flare: 14, curve: 2.32, wall: 10 },
  tracing: { across: 20, inset: 0.07, eye: 0.56, slope: 0.42, power: 1.6, half: 0.85, width: 0.022, relief: 2.1, stud: 0.78, high: 0.12 },
} as const;
const FINISH = {
  steel: ['steel', '#566e85'],
  silver: ['steel', '#9ab4c4'],
  blue: ['steel', '#30465c'],
  gold: ['trim', '#dbad69'],
  brass: ['trim', '#966137'],
  hide: ['strap', '#753b2a'],
  binding: ['strap', '#3c2927'],
  links: ['links', '#76889d'],
  wool: ['lining', '#30465c'],
  facing: ['lining', '#192938'],
  turquoise: ['jewel', '#4be4e4'],
} as const;

const TAPER = {
  below: 532, above: 633, ankle: -60, waist: 925, hip: 770, clearCentre: 9,
  peasant: [0.79, 0.83], ranger: [0.85, 0.84], warden: [0.91, 0.9],
  shaft: [0.79, 0.94], front: [1, 0.716], calf: 324, lip: 420, instep: 45,
  flare: 350, cuff: 493, boot: [0.83, 0.9], rim: [0.87, 0.91], hinge: 419, peak: 558, settle: 58,
} as const;

const KNEE = {
  seam: { from: [657, 691], to: [580, 632], half: [44, 36], thick: 3.4, crest: 1.8, steps: [10, 5] },
  gusset: { from: [656, 688], to: [642, 676], half: [44, 42], thick: 5.3, crest: 2.4, steps: [10, 1] },
  pad: { from: [688, 720], to: [570, 611], half: [56, 46], thick: 7.8, crest: 4, steps: [14, 9] },
  folded: { from: [693, 728], to: [667, 697], half: [59, 55], thick: 11.3, crest: 4.5, steps: [14, 3] },
  mail: { from: [807, 839], to: [573, 613], half: [55, 52], flank: 33, thick: 4.8, crest: 2.3, steps: [18, 16] },
  cuisse: { from: [832, 873], to: [681, 735], half: [53, 58], flank: 55, thick: 9, crest: 13, steps: [22, 12] },
  slide: { from: [718, 763], to: [641, 676], half: [61, 57], flank: 47, thick: 6.2, crest: 6, steps: [18, 6] },
  poleyn: { from: [650, 697], to: [568, 604], half: [64, 61], flank: 37, thick: 10, crest: 17, steps: [18, 9] },
  fan: { from: [644, 694], to: [623, 660], half: [64, 54], flank: 29, thick: 15, crest: 17, steps: [18, 4] },
  cheek: { from: [721, 682], to: [567, 612], half: [30, 27], turn: 95, thick: 15, crest: 15, steps: [10, 9] },
  back: { from: [828, 807], to: [703, 735], half: [43, 51], turn: 169, thick: 9, crest: 4.5, steps: [14, 8] },
  keeper: { from: [782, 773], to: [646, 662], half: [12, 10], turn: 164, thick: 8.5, crest: 2.3, steps: [4, 8] },
} as const satisfies Readonly<Record<string, Guard>>;

const BOOT = {
  vamp: { from: [81, 67], to: [134, 121], half: [69, 80], thick: 4.6, crest: 2.2, steps: [12, 6] },
  counter: { from: [112, 88], to: [40, 43], half: [87, 102], turn: 180, thick: 5.2, crest: 3.6, steps: [22, 6] },
  spat: { from: [292, 304], to: [189, 229], half: [35, 23], thick: 4.2, crest: 2.8, steps: [10, 8] },
  patch: { from: [374, 401], to: [264, 303], half: [42, 27], thick: 6, crest: 3.5, steps: [10, 8] },
  leaf: { from: [379, 404], to: [358, 386], half: [44, 41], thick: 9, crest: 5.4, steps: [10, 2] },
  gaiter: { from: [399, 423], to: [158, 190], half: [70, 58], thick: 5.2, crest: 3.4, steps: [20, 18] },
  collar: { from: [527, 507], to: [380, 413], half: [87, 80], thick: 4, crest: 3.6, steps: [28, 16] },
  fold: { from: [528, 508], to: [517, 497], half: [87, 86], thick: 6.2, crest: 3.9, steps: [28, 2] },
  strap: { from: [383, 399], to: [340, 370], half: [24, 25], turn: 180, thick: 4, crest: 2, steps: [12, 4] },
  greave: { from: [399, 422], to: [147, 192], half: [78, 63], thick: 5.7, crest: 6.5, steps: [22, 22] },
} as const satisfies Readonly<Record<string, Guard>>;

const HARNESS = {
  garter: 760, thong: 657, knee: 608, boss: 27, joint: [95, 645, 30],
  studs: [40, 635, 8.9],
  fasteners: [676, 765],
  heel: [180, 81, 8.5],
  leaves: [30, 350, 6.6],
  scales: { height: 702, count: 3, drop: 33, sweep: 28, half: 50, overlap: 4, roll: 3.3, steps: [12, 3] },
  lames: { start: 39, count: 4, length: 24, overlap: 5, point: 9, half: 77, roll: 3.1, steps: [12, 3] },
} as const;

export function fitLeg(name: string, point: Vector3): Vector3 {
  const { below, above, ankle, peasant, ranger, warden, hip, waist, clearCentre, boot, flare, cuff } = TAPER;
  const at: Vector3 = point.clone();
  const x: number = Math.abs(at.x) / MM;
  const y: number = at.y / MM;
  const shrink = ([side, depth]: readonly [number, number], share: number): void => {
    at.x += (Math.sign(at.x) * FIT.axis * MM - at.x) * (1 - side) * share * smooth(0, clearCentre, x);
    at.z += (ankle * MM - at.z) * (1 - depth) * share;
  };
  if (name === 'Warden_Feet') shrink(boot, smooth(flare, cuff, y));
  if (name === 'Warden_Feet' || name === 'Ranger_Feet') {
    const flareWeight: number = smooth(TAPER.calf, TAPER.lip, y);
    shrink(TAPER.shaft, flareWeight);
    shrink(TAPER.front, flareWeight * smooth(0, TAPER.instep, at.z / MM - ankle));
    const fold: number = smooth(TAPER.hinge, TAPER.peak, y);
    shrink(TAPER.rim, fold);
    at.y -= MM * fold * TAPER.settle;
  }
  if (name === 'Warden_Legs') shrink(warden, smooth(below, above, y) * (1 - smooth(hip, waist, y)));
  if (name === 'Peasant_Legs' || name === 'Ranger_Legs' || name === 'Warden_Legs') {
    shrink(name === 'Peasant_Legs' ? peasant : ranger, 1 - smooth(below, above, y));
  }
  return at;
}

function shell(x: number, z: number, width: number, depth: number, curve: number): number {
  return (Math.abs(x / width) ** curve + Math.abs(z / depth) ** curve) ** (-1 / curve);
}

function shin(x: number, z: number, height: number): number {
  const { foot, ankle, widest, neck, span, depth, flare, curve } = FIT.shin;
  const profile = ([low, middle, high]: readonly [number, number, number]): number =>
    mix(mix(low, middle, smooth(ankle, widest, height)), high, smooth(widest, neck, height));
  return shell(x, z, profile(span), profile(depth) + flare * (1 - smooth(foot, ankle, height)), curve);
}

function fit(soup: Soup, shaft: number, section: 'leg' | 'toe' | 'cuff' | 'shin' = 'leg'): Fit {
  const toe: boolean = section === 'toe';
  return (turn: number, along: number, lift: number): Vector3 => {
    const x: number = Math.sin(radians(turn));
    const z: number = Math.cos(radians(turn));
    const origin: Vector3 = (toe ? new Vector3(FIT.axis, FIT.toe, along) : new Vector3(FIT.axis, along, shaft)).multiplyScalar(MM);
    const direction: Vector3 = toe ? new Vector3(x, z, 0) : new Vector3(x, 0, z);
    if (section === 'cuff') {
      const { wide, deep, narrow, lower, curve, wall, knee, turnIn, high } = FIT.cap;
      const taper: number = smooth(BOOT.collar.to[0], knee, along);
      const close: number = smooth(knee, high, along);
      const width: number = mix(narrow, wide, taper * (1 - close));
      const depth: number = mix(lower, deep, taper) - turnIn * close;
      const rim: number = shell(x, z, width, depth, curve);
      const at = origin.addScaledVector(direction, MM * (rim + (lift === FIT.sink ? -wall : lift)));
      at.x = Math.max(FIT.cap.clear * MM, at.x);
      return at;
    }
    const radius: number = outermost(soup, origin, direction, FIT.reach * MM);
    if (radius === 0) throw new Error(`Missing ${toe ? 'toe' : 'leg'} at ${along} mm, ${turn} degrees`);
    if (section === 'shin') {
      const skin: number = shin(x, z, along) * MM;
      const depth: number = lift === FIT.sink ? skin - FIT.shin.wall * MM : skin;
      return origin.addScaledVector(direction, Math.max(radius, depth) + lift * MM);
    }
    return origin.addScaledVector(direction, radius + lift * MM);
  };
}

function piece(cut: ClothPart, color: string, pin?: Vector3): Ornament {
  return { cut, color: new Color(color), ...(pin === undefined ? {} : { pin }) };
}

function panel(across: number, down: number, point: Face, loop: boolean): Cloth {
  const us: readonly number[] = loop ? steps(across) : [0, ...steps(across), 1];
  const vs: readonly number[] = [0, ...steps(down), 1];
  const grid: Grid = vs.map((v: number, row: number): Vector3[] => us.map((u: number, column: number): Vector3 => {
    const wall: boolean = row === 0 || row === vs.length - 1 || (!loop && (column === 0 || column === us.length - 1));
    return point(u * 2 - 1, v, wall);
  }));
  return { grid, facing: 1 };
}

function finished([material, color]: Finish, cloth: Cloth): Ornament {
  return piece(sheet(material, cloth, material === 'links' ? FIT.mail : FIT.repeats), color);
}

function make(finish: Finish, across: number, down: number, point: Face, loop: boolean = false): Ornament {
  return finished(finish, panel(across, down, point, loop));
}

function spotAt(at: Vector3, angle: number): Spot {
  return { at, normal: new Vector3(Math.sin(radians(angle)), 0, Math.cos(radians(angle))) };
}

function clasp(at: Vector3, angle: number, gem: boolean): Ornament[] {
  const { size, bevel, depth, rise, stone } = FIT.clasp;
  const spot: Spot = spotAt(at, angle);
  const stoneAt = ([material, color]: Finish, scale: number, height: number): Ornament => {
    const radius: number = scale * size * MM;
    const frame = placedOn(spot, new Vector3(0, 1, 0), height * size * MM);
    const body: OctahedronGeometry = new OctahedronGeometry(radius).scale(bevel, 1, depth);
    const cut: ClothPart = carved(body, material, frame);
    const facets = body.getAttribute('normal');
    const normals: number[] = [];
    for (let index: number = 0; index < facets.count; index += 1) {
      normals.push(...new Vector3().fromBufferAttribute(facets, index).transformDirection(frame).toArray());
    }
    return piece({ ...cut, normals }, color, at);
  };
  return [stoneAt(FINISH.gold, 1, 0), stoneAt(gem ? FINISH.turquoise : FINISH.binding, stone, rise)];
}

function belt(on: Fit, height: number, color: Finish): Ornament[] {
  const band = FIT.band;
  const centre = (angle: number): number => height - band.dip * Math.cos(radians(angle));
  const padding = (angle: number): number => band.lift + band.pad * Math.max(0, -Math.cos(radians(angle)));
  const strap = make(color, band.segments, band.rows, (u: number, v: number, wall: boolean): Vector3 => {
    const angle: number = FIT.turn * u;
    return on(angle, centre(angle) + band.height * (0.5 - v), wall ? FIT.sink : padding(angle));
  }, true);
  const loop = make(FINISH.brass, FIT.corners, 2, (u: number, v: number, wall: boolean): Vector3 => {
    const angle: number = band.keeper + band.width * u;
    return on(angle, centre(angle) + (band.height + FIT.rivet) * (0.5 - v), wall ? FIT.sink : padding(angle) + FIT.glint);
  });
  const pins: Ornament[] = band.studs.map((turn: number): Ornament => rivet(spotAt(on(turn, centre(turn), padding(turn)), turn)));
  return [strap, loop, ...pins, ...clasp(on(band.keeper, centre(band.keeper), padding(band.keeper) + FIT.glint), band.keeper, false)];
}

function guard(on: Fit, finish: Finish, plan: Guard, edging?: Finish, etch?: Finish): Ornament[] {
  const { from, to, half, thick, crest, roll = 0, turn = 0, flank = 0, steps: [across, down] } = plan;
  const angle = (u: number, v: number): number => turn + u * mix(...half, v) + flank * Math.max(0, u) ** 2;
  const face = (u: number, v: number, wall: boolean, extra: number): Vector3 => {
    const edge: number = Math.abs(u);
    const along: number = mix(mix(...from, edge), mix(...to, edge), v);
    const lift: number = thick + roll * (v - 0.5) + crest * (1 - edge) * (FIT.arch + (1 - FIT.arch) * Math.sin(Math.PI * v));
    return on(angle(u, v), along, wall ? FIT.sink : lift + extra);
  };
  const cloth: Cloth = panel(across, down, (u: number, v: number, wall: boolean): Vector3 => face(u, v, wall, 0), false);
  const parts: Ornament[] = [finished(finish, cloth)];
  if (edging !== undefined) {
    parts.push(make(edging, across, 1, (u: number, v: number, wall: boolean): Vector3 => {
      const margin: number = FIT.rivet / Math.abs(mix(...from, Math.abs(u)) - mix(...to, Math.abs(u)));
      return face(u, 1 - margin * (1 - v), false, wall ? -FIT.glint : FIT.glint);
    }));
  }
  if (etch !== undefined) {
    const line = FIT.tracing;
    const onPlate = (u: number, v: number): Spot => spotOn(cloth, { column: 1 + (u + 1) * across / 2, row: 1 + v * down });
    for (const offset of [0, line.inset]) {
      parts.push(make(offset === 0 ? etch : FINISH.brass, line.across, 2, (u: number, v: number, wall: boolean): Vector3 => {
        const wing: number = line.eye - line.slope * Math.abs(u) ** line.power;
        const width: number = offset === 0 ? line.width : line.width / 2;
        const rise: number = wall ? -line.relief : line.relief * (1 - Math.abs(v - 0.5));
        return raised(onPlate(u * line.half, wing + offset + width * (2 * v - 1)), rise * MM);
      }));
    }
    for (const u of [-line.stud, line.stud]) {
      parts.push(rivet(onPlate(u, line.high)));
    }
  }
  return parts;
}

function rivet(spot: Spot): Ornament {
  return piece(stud('trim', spot, FIT.rivet * MM, FIT.rivet * MM * FIT.arch), FINISH.gold[1], spot.at);
}

function rivets(on: Fit, [angle, height, lift]: readonly [number, number, number]): Ornament[] {
  return [-angle, angle].map((turn: number): Ornament => rivet(spotAt(on(turn, height, lift), turn)));
}

function scales(on: Fit): Ornament[] {
  const { height, count, drop, sweep, half, overlap, roll, steps: grid } = HARNESS.scales;
  return Array.from({ length: count }, (_: unknown, index: number): Ornament[] => {
    const top: number = height - index * drop;
    const bottom: number = top - drop - overlap;
    return guard(on, index % 2 === 0 ? FINISH.steel : FINISH.blue, {
      from: [top, top + sweep], to: [bottom, bottom + sweep], half: [half, half],
      thick: KNEE.pad.thick, crest: KNEE.pad.crest, roll, steps: grid,
    }, index === count - 1 ? FINISH.gold : FINISH.silver);
  }).flat();
}

function trousers(on: Fit, kind: ArmourMaterial, field: boolean): Ornament[] {
  const { garter, thong, knee, boss, joint } = HARNESS;
  switch (kind) {
    case 'cloth': return [
      ...guard(on, FINISH.wool, KNEE.seam),
      ...guard(on, FINISH.facing, KNEE.gusset, FINISH.brass),
    ];
    case 'leather': return [
      ...belt(on, garter, FINISH.binding),
      ...belt(on, thong, FINISH.hide),
      ...guard(on, FINISH.binding, KNEE.keeper, FINISH.brass),
      ...HARNESS.fasteners.map((height: number): Ornament => rivet(spotAt(on(KNEE.keeper.turn, height, KNEE.keeper.thick + KNEE.keeper.crest), KNEE.keeper.turn))),
      ...guard(on, field ? FINISH.binding : FINISH.hide, KNEE.pad, FINISH.brass),
      ...guard(on, field ? FINISH.steel : FINISH.binding, KNEE.folded, FINISH.gold),
      ...rivets(on, HARNESS.studs),
    ];
    case 'mail': return [
      ...belt(on, garter, FINISH.hide),
      ...guard(on, FINISH.links, KNEE.mail, FINISH.brass),
      ...scales(on),
    ];
    case 'plate': return [
      ...belt(on, garter, FINISH.binding),
      ...belt(on, thong, FINISH.hide),
      ...guard(on, FINISH.steel, KNEE.cuisse, FINISH.gold, FINISH.gold),
      ...guard(on, FINISH.blue, KNEE.slide, FINISH.brass),
      ...guard(on, FINISH.steel, KNEE.poleyn, FINISH.gold),
      ...guard(on, FINISH.silver, KNEE.fan, FINISH.gold),
      ...guard(on, FINISH.blue, KNEE.cheek, FINISH.gold, FINISH.silver),
      ...guard(on, FINISH.blue, KNEE.back, FINISH.gold, FINISH.silver),
      ...clasp(on(0, knee, boss), 0, true),
      ...clasp(on(...joint), joint[0], false),
    ];
  }
  throw new Error('Unknown trouser material');
}

function lames(on: Fit, plate: boolean): Ornament[] {
  const { start, count, length, overlap, point, half, roll, steps: grid } = HARNESS.lames;
  return Array.from({ length: count }, (_: unknown, index: number): Ornament[] => {
    const from: number = start + index * length;
    const to: number = from + length;
    return guard(on, index % 2 === 0 ? FINISH.steel : FINISH.blue, {
      from: [from - overlap, from - overlap - point], to: [to, to - point], half: [half, half],
      thick: FIT.rivet, crest: FIT.glint, roll, steps: grid,
    }, plate ? FINISH.brass : FINISH.silver);
  }).flat();
}

function boots(soup: Soup, kind: ArmourMaterial, field: boolean, short: boolean): Ornament[] {
  const shaft: Fit = fit(soup, FIT.boot);
  const toe: Fit = fit(soup, FIT.boot, 'toe');
  const cuff: Fit = fit(soup, FIT.boot, 'cuff');
  const front: Fit = fit(soup, FIT.boot, 'shin');
  switch (kind) {
    case 'cloth': return [
      ...guard(shaft, short ? FINISH.binding : FINISH.hide, BOOT.spat, FINISH.brass),
      ...guard(toe, FINISH.binding, BOOT.vamp, FINISH.brass),
    ];
    case 'leather': return [
      ...guard(shaft, FINISH.binding, BOOT.strap, FINISH.brass),
      ...guard(shaft, FINISH.binding, BOOT.counter, FINISH.brass),
      ...guard(shaft, FINISH.binding, BOOT.patch, FINISH.brass),
      ...guard(shaft, field ? FINISH.steel : FINISH.hide, BOOT.leaf, FINISH.gold),
      ...rivets(shaft, HARNESS.leaves),
      ...guard(toe, field ? FINISH.steel : FINISH.hide, BOOT.vamp, FINISH.brass),
    ];
    case 'mail': return [
      ...guard(cuff, FINISH.steel, BOOT.collar, FINISH.silver),
      ...guard(cuff, FINISH.blue, BOOT.fold, FINISH.silver),
      ...guard(front, FINISH.links, BOOT.gaiter, FINISH.brass),
      ...guard(shaft, FINISH.blue, BOOT.counter, FINISH.silver),
      ...lames(toe, false),
    ];
    case 'plate': return [
      ...guard(front, FINISH.steel, BOOT.greave, FINISH.brass),
      ...guard(cuff, FINISH.blue, BOOT.collar, FINISH.gold),
      ...guard(cuff, FINISH.steel, BOOT.fold, FINISH.gold),
      ...clasp(cuff(...FIT.cap.badge), 0, true),
      ...guard(shaft, FINISH.steel, BOOT.counter, FINISH.gold),
      ...clasp(shaft(...HARNESS.heel), HARNESS.heel[0], false),
      ...lames(toe, true),
    ];
  }
  throw new Error('Unknown boot material');
}

export function legCraft(name: string, soup: Soup, kind: ArmourMaterial): Ornament[] {
  const field: boolean = name.startsWith('Warden_');
  const side = (left: boolean): Ornament[] => {
    const local: Soup = left ? { corners: soup.corners.map((value: number, index: number): number => index % 3 === 0 ? -value : value) } : soup;
    const single: Soup = within(local, new Vector3(0, 0, -FIT.width * MM), new Vector3(FIT.width, FIT.top, FIT.width).multiplyScalar(MM));
    if (name.endsWith('_Legs')) return trousers(fit(single, FIT.trouser), kind, field);
    if (name.endsWith('_Feet')) return boots(single, kind, field, name === 'Peasant_Feet');
    throw new Error(`Unknown lower garment ${name}`);
  };
  return [...side(false), ...side(true).map(({ cut, color, pin }: Ornament): Ornament => {
    const opposite: ClothPart = mirrored(cut);
    return pin === undefined ? { cut: opposite, color } : { cut: opposite, color, pin: new Vector3(-pin.x, pin.y, pin.z) };
  })];
}
