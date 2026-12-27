import { Color, Vector3 } from 'three';
import type { ArmourMaterial } from '../sim/content/types.ts';
import { outermost, radians, smooth, within, type ClothPart, type Soup } from './mage-cloth-shape.ts';
import { stud } from './mage-notions.ts';
import { mirrored, mix, sheet, spotOn, steps, type Cloth, type Grid, type Spot } from './mage-tailor.ts';
import type { Ornament } from './traveller-regalia.ts';

type Fit = (turn: number, along: number, lift: number) => Vector3;
type Face = (u: number, v: number, wall: boolean) => Vector3;
type Edge = readonly [middle: number, outer: number];
type Finish = readonly [material: string, color: string];

interface Guard {
  readonly from: Edge;
  readonly to: Edge;
  readonly half: readonly [start: number, end: number];
  readonly thick: number;
  readonly crest: number;
  readonly turn?: number;
  readonly flank?: number;
  readonly steps: readonly [across: number, down: number];
  readonly pins?: readonly Edge[];
}

const MM: number = 0.001;
const FIT = {
  axis: 91, trouser: -43, boot: -60, reach: 180, width: 230, top: 1100,
  repeats: 5, mail: 1.55, sink: -1.2, turn: 180, rivet: 3.7, head: 1.85,
  band: { height: 17, lift: 2.6, dip: 7, half: 134, upper: 777, lower: 631, steps: 40 },
  shin: { heel: 98, ankle: 172, widest: 377, knee: 517, span: [37, 63, 57], front: [48, 64, 68], back: [46, 85, 71],
    heelSpan: 9, heelFront: 29, heelBack: 19, ridge: 3, falloff: 6, outside: 2 },
  shaft: { top: 517, dip: 12, bottom: 102, rise: 10, sink: 15, rows: 34, across: 44, pleat: 0.85, spacing: 7, bow: 1.4,
    anchor: 283, depth: 30, inset: 12, shoe: 3.5 },
  plate: { top: 534, dip: 25, bottom: 122, rise: 21, lip: 4, bead: 1.1, front: 96, back: 87, nape: 8,
    roll: 3.4, shoulder: 1.6, sink: 10, pins: [4, 26], steps: [24, 32] },
} as const;
const FINISH = {
  steel: ['steel', '#878781'],
  overlap: ['steel', '#777671'],
  hide: ['strap', '#4a3628'],
  binding: ['strap', '#494440'],
  links: ['links', '#777671'],
  wool: ['lining', '#555047'],
} as const;
const TAPER = {
  knee: 531, thigh: 649, hip: 808, waist: 948, centre: 9, ankle: 75, shoe: 104,
  rim: 380, peak: 558, settle: 78, bootLimit: 0.92, tuck: 0.9, open: 566,
  buried: 0.64, lower: 155, calf: 370, tucked: 478,
  ball: 40, end: 156, toeHeight: 0.87, toeWidth: 0.94, sole: 12,
  peasant: [0.76, 0.8], ranger: [0.8, 0.82], warden: [0.84, 0.85], upper: [0.92, 0.93],
} as const;

const CUT = {
  patch: { from: [677, 656], to: [573, 594], half: [41, 39], thick: 2.1, crest: 0.8, steps: [14, 9] },
  pad: { from: [704, 682], to: [565, 594], half: [49, 45], flank: 27, thick: 4.3, crest: 2.7, steps: [18, 12] },
  mail: { from: [850, 866], to: [557, 571], half: [70, 56], flank: 34, thick: 4.4, crest: 1.3, steps: [24, 22] },
  cuisse: { from: [862, 839], to: [686, 704], half: [53, 38], flank: 27, thick: 6.5, crest: 3.3, pins: [[-0.9, 0.5], [0.9, 0.5]], steps: [20, 14] },
  upper: { from: [701, 717], to: [637, 654], half: [38, 44], flank: 26, thick: 4.7, crest: 1.8, steps: [20, 6] },
  lower: { from: [598, 609], to: [546, 566], half: [44, 41], flank: 19, thick: 4.8, crest: 1.6, steps: [18, 5] },
  poleyn: { from: [660, 662], to: [579, 594], half: [51, 44], flank: 33, thick: 7, crest: 6.6, pins: [[-0.9, 0.5]], steps: [20, 10] },
  wing: { from: [676, 648], to: [588, 616], half: [23, 22], turn: 89, thick: 9.1, crest: 1.5, pins: [[0, 0.5]], steps: [10, 8] },
  counter: { from: [103, 76], to: [28, 29], half: [88, 103], turn: 180, thick: 2.2, crest: 0.6, steps: [20, 8] },
} as const satisfies Readonly<Record<string, Guard>>;

function contour(x: number, z: number, y: number): number {
  const s = FIT.shin;
  const flare: number = 1 - smooth(s.heel, s.ankle, y);
  const calf: number = smooth(s.ankle, s.widest, y);
  const bend: number = smooth(s.widest, s.knee, y);
  const span = ([ankle, widest, knee]: readonly [number, number, number]): number => mix(mix(ankle, widest, calf), knee, bend);
  const width: number = span(s.span) + flare * s.heelSpan + s.outside * x * calf * (1 - bend);
  const depth: number = z > 0 ? span(s.front) + flare * s.heelFront : span(s.back) + flare * s.heelBack;
  return 1 / Math.hypot(x / width, z / depth);
}

function tuck(at: Vector3, share: number, limit: number): void {
  const axis: number = Math.sign(at.x) * FIT.axis * MM;
  const centre: number = FIT.boot * MM;
  const x: number = at.x - axis;
  const z: number = at.z - centre;
  const radius: number = Math.hypot(x, z);
  if (radius === 0) return;
  const inside: number = MM * limit * contour(x / radius, z / radius, at.y / MM);
  const scale: number = mix(1, Math.min(1, inside / radius), share);
  at.x = axis + x * scale;
  at.z = centre + z * scale;
}

export function fitLeg(name: string, point: Vector3): Vector3 {
  const p = TAPER;
  const at: Vector3 = point.clone();
  const y: number = at.y / MM;
  const axis: number = Math.sign(at.x) * FIT.axis * MM;
  if (name === 'Ranger_Feet' || name === 'Warden_Feet' || name === 'Peasant_Feet') {
    const toe: number = smooth(p.ball, p.end, at.z / MM) * (1 - smooth(p.ankle, p.shoe, y));
    at.y -= Math.max(0, at.y - p.sole * MM) * toe * (1 - p.toeHeight);
    at.x += (axis - at.x) * toe * (1 - p.toeWidth);
    at.y -= MM * p.settle * smooth(p.rim, p.peak, y);
    if (y > p.ankle) tuck(at, smooth(p.ankle, p.shoe, y), mix(p.bootLimit, p.buried, smooth(p.shoe, p.lower, y)));
  }
  if (name === 'Peasant_Legs' || name === 'Ranger_Legs' || name === 'Warden_Legs') {
    const lower = name === 'Peasant_Legs' ? p.peasant : p.ranger;
    const upper = name === 'Warden_Legs' ? p.warden : p.upper;
    const knee: number = smooth(p.knee, p.thigh, y);
    const cloth: number = 1 - smooth(p.hip, p.waist, y);
    at.x += (axis - at.x) * (1 - mix(lower[0], upper[0], knee)) * cloth * smooth(0, p.centre, Math.abs(at.x) / MM);
    at.z += (FIT.boot * MM - at.z) * (1 - mix(lower[1], upper[1], knee)) * cloth;
    if (y < p.open) tuck(at, 1 - smooth(FIT.shaft.top, p.open, y), mix(p.buried, p.tuck, smooth(p.calf, p.tucked, y)));
  }
  return at;
}

function fit(soup: Soup, shaft: number): Fit {
  return (turn: number, along: number, lift: number): Vector3 => {
    const x: number = Math.sin(radians(turn));
    const z: number = Math.cos(radians(turn));
    const origin: Vector3 = new Vector3(FIT.axis, along, shaft).multiplyScalar(MM);
    const direction: Vector3 = new Vector3(x, 0, z);
    const radius: number = outermost(soup, origin, direction, FIT.reach * MM);
    if (radius === 0) throw new Error(`Missing leg at ${along} mm, ${turn} degrees`);
    return origin.addScaledVector(direction, radius + lift * MM);
  };
}

function panel(across: number, down: number, point: Face, loop: boolean = false): Cloth {
  const us: readonly number[] = loop ? steps(across) : [0, ...steps(across), 1];
  const vs: readonly number[] = [0, ...steps(down), 1];
  const grid: Grid = vs.map((v: number, row: number): Vector3[] => us.map((u: number, column: number): Vector3 => {
    const wall: boolean = row === 0 || row === vs.length - 1 || (!loop && (column === 0 || column === us.length - 1));
    return point(u * 2 - 1, v, wall);
  }));
  return { grid, facing: 1 };
}

function finished([material, color]: Finish, cloth: Cloth): Ornament {
  return { cut: sheet(material, cloth, material === 'links' ? FIT.mail : FIT.repeats), color: new Color(color) };
}

function rivet(spot: Spot): Ornament {
  return { cut: stud('steel', spot, FIT.rivet * MM, FIT.head * MM), color: new Color(FINISH.overlap[1]), pin: spot.at };
}

function guard(on: Fit, finish: Finish, plan: Guard): Ornament[] {
  const { from, to, half, thick, crest, turn = 0, flank = 0, steps: [across, down] } = plan;
  const cloth: Cloth = panel(across, down, (u: number, v: number, wall: boolean): Vector3 => {
    const edge: number = u * u;
    const along: number = mix(mix(...from, edge), mix(...to, edge), v);
    const lift: number = thick + crest * (1 - edge) * Math.sin(Math.PI * v);
    return on(turn + u * mix(...half, v) + flank * Math.max(0, u) ** 2, along, wall ? FIT.sink : lift);
  });
  const pins = plan.pins ?? [];
  return [finished(finish, cloth), ...pins.map(([u, v]: Edge): Ornament => rivet(spotOn(cloth, { column: 1 + (u + 1) * across / 2, row: 1 + v * down })))];
}

function retention(on: Fit, height: number): Ornament {
  const band = FIT.band;
  return finished(FINISH.binding, panel(band.steps, 2, (u: number, v: number, wall: boolean): Vector3 => {
    const angle: number = FIT.turn + u * band.half;
    const middle: number = height + band.dip * Math.cos(radians(angle));
    return on(angle, middle + band.height * (0.5 - v), wall ? FIT.sink : band.lift);
  }));
}

function trousers(on: Fit, kind: ArmourMaterial, field: boolean): Ornament[] {
  switch (kind) {
    case 'cloth': return guard(on, FINISH.wool, CUT.patch);
    case 'leather': return [
      retention(on, FIT.band.lower),
      ...guard(on, field ? FINISH.binding : FINISH.hide, CUT.pad),
    ];
    case 'mail': return [
      retention(on, FIT.band.upper),
      ...guard(on, FINISH.links, CUT.mail),
      ...guard(on, FINISH.overlap, CUT.poleyn),
    ];
    case 'plate': return [
      retention(on, FIT.band.upper),
      retention(on, FIT.band.lower),
      ...guard(on, FINISH.steel, CUT.cuisse),
      ...guard(on, FINISH.overlap, CUT.upper),
      ...guard(on, FINISH.overlap, CUT.lower),
      ...guard(on, FINISH.steel, CUT.poleyn),
      ...guard(on, FINISH.steel, CUT.wing),
    ];
  }
  throw new Error('Unknown trouser material');
}

function shin(turn: number, height: number, lift: number): Vector3 {
  const x: number = Math.sin(radians(turn));
  const z: number = Math.cos(radians(turn));
  const radius: number = contour(x, z, height) + lift;
  return new Vector3(FIT.axis + radius * x, height, FIT.boot + radius * z).multiplyScalar(MM);
}

function rim(front: number): number {
  const g = FIT.plate;
  return g.top - g.dip * (1 - front) - g.nape * Math.max(0, -front);
}

function sleeve(kind: ArmourMaterial, road: boolean): Ornament {
  const s = FIT.shaft;
  const fabric: Finish = kind === 'mail' ? FINISH.links : kind === 'cloth' && !road ? FINISH.wool : FINISH.hide;
  return finished(fabric, panel(s.across, s.rows, (u: number, v: number, wall: boolean): Vector3 => {
    const turn: number = u * FIT.turn;
    const front: number = Math.cos(radians(turn));
    const top: number = kind === 'plate' ? rim(front) - s.inset : s.top + s.dip * front;
    const height: number = mix(top, s.bottom + s.rise * front ** 2, v);
    const crease: number = s.pleat * Math.sin(height / s.spacing + front * s.bow) * smooth(FIT.shin.widest, FIT.shin.ankle, height);
    const bottom: number = 1 - smooth(s.bottom, FIT.shin.ankle, height);
    return shin(turn, height, wall ? -s.sink : crease - s.shoe * bottom);
  }, true));
}

function greave(rear: boolean): Ornament[] {
  const g = FIT.plate;
  const [across, down] = g.steps;
  const shell: Cloth = panel(across, down, (u: number, v: number, wall: boolean): Vector3 => {
    const turn: number = rear ? FIT.turn + u * g.back : u * g.front;
    const front: number = Math.cos(radians(turn));
    const top: number = rim(front);
    const bottom: number = g.bottom + g.rise * front ** 2;
    const row: number = v * down;
    const edge: number = Math.min(row, down - row);
    const turnBack: number = edge * g.shoulder;
    const height: number = edge < 2 ? (v < 0.5 ? top - turnBack : bottom + turnBack)
      : mix(top - g.roll, bottom + g.roll, (row - 2) / (down - 4));
    const ridge: number = FIT.shin.ridge * Math.max(0, front) ** FIT.shin.falloff * Math.sin(Math.PI * v);
    const lift: number = rear ? g.lip : g.lip + g.bead + ridge;
    const inset: number = edge === 0 ? -g.sink : FIT.sink;
    return shin(turn, height, wall ? inset : lift + (edge === 1 ? g.bead : 0));
  });
  const pieces: Ornament[] = [finished(rear ? FINISH.overlap : FINISH.steel, shell)];
  if (!rear) {
    for (const row of g.pins) {
      pieces.push(rivet(spotOn(shell, { row: 1 + row, column: across })));
    }
  }
  return pieces;
}

function boots(soup: Soup, kind: ArmourMaterial, road: boolean): Ornament[] {
  const shoe = guard(fit(soup, FIT.boot), FINISH.hide, CUT.counter);
  const calf = [sleeve(kind, road), ...(kind === 'plate' ? [...greave(false), ...greave(true)] : [])];
  const pin = new Vector3(FIT.axis, FIT.shaft.anchor, FIT.boot + FIT.shaft.depth).multiplyScalar(MM);
  return [...shoe, ...calf.map(({ cut, color }: Ornament): Ornament => ({ cut, color, pin }))];
}

export function legCraft(name: string, soup: Soup, kind: ArmourMaterial): Ornament[] {
  const field: boolean = name.startsWith('Warden_');
  const side = (left: boolean): Ornament[] => {
    const local: Soup = left ? { corners: soup.corners.map((value: number, index: number): number => index % 3 === 0 ? -value : value) } : soup;
    const single: Soup = within(local, new Vector3(0, 0, -FIT.width * MM), new Vector3(FIT.width, FIT.top, FIT.width).multiplyScalar(MM));
    if (name.endsWith('_Legs')) return trousers(fit(single, FIT.trouser), kind, field);
    if (name.endsWith('_Feet')) return boots(single, kind, name === 'Ranger_Feet');
    throw new Error(`Unknown lower garment ${name}`);
  };
  return [...side(false), ...side(true).map(({ cut, color, pin }: Ornament): Ornament => {
    const opposite: ClothPart = mirrored(cut);
    return pin === undefined ? { cut: opposite, color } : { cut: opposite, color, pin: new Vector3(-pin.x, pin.y, pin.z) };
  })];
}
