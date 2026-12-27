import { Color, Vector3 } from 'three';
import { radians, smooth, type ClothPart } from './mage-cloth-shape.ts';
import { mirrored, mix, need, sheet, steps, type Grid } from './mage-tailor.ts';
import type { Shares } from './mage-worn-parts.ts';

type Section = readonly [height: number, halfWidth: number, back: number, front: number, colour: string, hem?: number];
type Mark = readonly [angle: number, row: number];
type Edge = (v: number) => Mark;

export interface BootCut {
  readonly cloth: ClothPart;
  readonly colours: readonly number[];
}

const MM: number = 0.001;
const FIT = {
  axis: 91, panels: 48, calfPanels: 48, turn: 360, repeat: 9.5, weave: 4.8,
  ankle: [69, 157], toe: [24, 92], calf: [478, 501], thighShare: 0.115,
  knee: { join: 425, hem: 496, ease: 8.5, centre: -60, angle: 34, turn: 37,
    radii: [61, 56, 57, 56, 54, 49, 48, 49, 51, 53, 58, 60, 53, 49, 45, 42, 40, 39, 39, 40, 43, 49, 57, 60, 61] },
  sole: { tip: 11, start: 96, end: 163, arch: 10, hollow: -23, span: 49, heel: -80, ball: 63, tipWidth: 0.72, offset: 6 },
  boot: { round: 0.75, ankle: 139, collar: 158, crown: 210, point: 11, scoop: 14, bias: 3.2, tuck: 2.7, toe: 0.27, waist: 0.14, shorten: 13 },
  crease: { depth: 0.85, pitch: 5.1, phase: 2.4, start: 234, peak: 295, fall: 408, end: 476 },
  seam: { half: 1.4, depth: 1.1, lean: 12, side: 103 },
  lace: { start: 15.25, pitch: 1.43, count: 7, angle: 24, width: 0.155, rise: 2.35, twist: 1.16, edge: 6.5, base: 13.9, top: 25.4, steps: 12, bevel: 0.65, rivet: 0.54, fold: 0.78 },
  toeCap: { tip: 12.76, curve: 0.44, base: 10, span: 69, panels: 28, depth: 1.3, width: 0.081, start: 11.5, end: 16.4 },
  inlay: { lift: 1.35, border: 1.7, heel: 180, inset: 7.5, edge: 0.94, trim: 1.83,
    outer: [[134, 9], [113, 14], [82, 18], [72, 21], [40, 26.4]], inner: [[139, 10], [117, 14], [88, 18], [77, 21], [69, 22]],
    arrow: [[0, 10], [7, 16], [17, 20], [0, 25.5]], gem: [[0, 15], [10, 20], [0, 23]], spark: [[0, 17], [4, 20], [0, 21.5]] },
} as const;

const COLOUR = {
  sole: '#211e21', edge: '#413639', welt: '#694a36', grain: '#423432', shadow: '#251f24', polished: '#362b2c',
  quarter: '#29252b', lace: '#624a3e', inset: '#1d1b22', brass: '#bd9b6b', enamel: '#67d9cd',
  cloth: '#433f3d', gather: '#393638', fold: '#4e4946', seam: '#29272b',
} as const;
const C = COLOUR;
const LAST: readonly Section[] = [
  [-2, 0, 0, 0, C.sole], [-2, 47, -121, 144, C.sole], [-2, 52, -130, 156, C.sole],
  [1, 54, -133, 159, C.sole], [10, 54, -133, 159, C.sole], [12, 53, -132, 158, C.edge],
  [13, 52, -131, 157, C.sole], [15, 54, -133, 159, C.welt], [17, 54, -133, 159, C.edge],
  [19, 51, -130, 156, C.shadow], [22, 51, -130, 156, C.polished], [34, 51, -129, 151, C.polished],
  [43, 50, -128, 135, C.grain], [50, 48, -127, 107, C.grain], [56, 47, -127, 75, C.polished],
  [64, 46, -126, 51, C.grain], [75, 45, -125, 32, C.grain], [88, 44, -123, 16, C.grain],
  [102, 43, -119, 5, C.polished], [114, 43, -115, -1, C.grain], [125, 41, -111, -6, C.polished],
  [136, 42, -108, -6, C.grain], [150, 40, -106, -10, C.polished], [168, 40, -106, -10, C.grain],
  [184, 41, -106, -10, C.grain], [199, 42, -108, -9, C.polished], [201, 43, -109, -8, C.shadow],
  [206, 43, -109, -8, C.welt], [209, 42, -108, -9, C.polished], [210, 39, -105, -12, C.shadow],
  [205, 34, -99, -17, C.shadow],
];
const CUT: readonly Section[] = [
  [163, 34, -100, -19, C.gather], [183, 37, -103, -15, C.gather], [198, 38, -104, -14, C.cloth], [212, 38, -104, -14, C.cloth],
  [219, 40, -108, -13, C.fold], [226, 40, -109, -13, C.cloth], [234, 39, -108, -14, C.gather],
  [242, 43, -113, -11, C.fold], [251, 43, -114, -11, C.cloth], [264, 44, -115, -11, C.cloth],
  [278, 47, -120, -10, C.cloth], [297, 51, -127, -8, C.cloth], [317, 56, -135, -6, C.cloth],
  [339, 61, -142, -3, C.cloth], [360, 64, -146, 0, C.cloth], [378, 65, -147, 2, C.cloth],
  [397, 65, -145, 4, C.cloth], [414, 64, -142, 5, C.cloth], [431, 62, -138, 6, C.cloth],
  [446, 60, -132, 6, C.cloth], [457, 59, -130, 6, C.cloth], [466, 57, -128, 6, C.gather],
  [474, 58, -129, 7, C.fold, 7], [481, 58, -129, 8, C.cloth, 5], [487, 57, -128, 8, C.gather, 3.8],
  [492, 58, -129, 9, C.cloth, 5], [495, 59, -129, 9, C.cloth, 5.1], [497, 58, -128, 8, C.gather, 3.9],
  [498, 54, -122, 4, C.seam, 1.8], [497, 43, -108, -7, C.seam, -5], [489, 41, -104, -10, C.seam, -11],
];

export function bootWeights(at: Vector3): Shares {
  const side: string = at.x > 0 ? 'l' : 'r';
  const y: number = at.y / MM;
  const shin: number = smooth(...FIT.ankle, y);
  const knee = FIT.knee;
  const arc: number = Math.atan2(Math.abs(at.x) / MM - FIT.axis, at.z / MM - knee.centre);
  const thigh: number = smooth(...FIT.calf, y) * FIT.thighShare * (1 - smooth(0, radians(knee.turn), Math.abs(arc - radians(knee.angle))));
  const toe: number = smooth(...FIT.toe, at.z / MM) * (1 - shin);
  return new Map([['calf_' + side, shin - thigh], ['foot_' + side, 1 - shin - toe], ['ball_' + side, toe], ['thigh_' + side, thigh]]);
}

function leather([height, width, back, front]: Section, turn: number): Vector3 {
  const s = FIT.sole;
  const b = FIT.boot;
  const flat: number = 1 - smooth(s.start, b.ankle, height);
  const crown: number = smooth(b.collar, b.crown, height);
  const arc: number = Math.sin(turn);
  const face: number = Math.cos(turn);
  const rounded = (n: number): number => Math.sign(n) * Math.abs(n) ** mix(1, b.round, flat);
  const z: number = mix(back, front, (1 + rounded(face)) / 2);
  const instep: number = Math.max(0, 1 - ((z - s.hollow) / s.span) ** 2);
  const box: number = smooth(s.hollow, s.ball, z);
  const widthScale: number = mix(s.tipWidth, 1, box) + (1 - s.tipWidth) * (1 - smooth(s.heel, s.hollow, z)) / 2;
  const taper: number = 1 - b.toe * smooth(s.start, s.end, z) - b.waist * instep ** 2;
  const x: number = width * rounded(arc) * mix(1, widthScale * taper, flat) - s.offset * box * flat;
  const y: number = height + s.tip * smooth(s.start, s.end, z) + s.arch * instep ** 2 * flat
    + crown * (-b.shorten + b.point * Math.max(0, face) ** 2 - b.scoop * Math.max(0, -face) + arc * b.bias);
  return new Vector3(FIT.axis + x, y, z).multiplyScalar(MM);
}

function twill([height, width, back, front, , hem]: Section, turn: number): Vector3 {
  const f = FIT.crease;
  const arc: number = Math.sin(turn);
  const face: number = Math.cos(turn);
  const sweep: number = smooth(f.start, f.peak, height) * (1 - smooth(f.fall, f.end, height));
  const fold: number = Math.sin(height / f.pitch + f.phase * arc + face);
  const bias: number = FIT.boot.tuck * arc * sweep + f.depth * fold;
  const x: number = (width + bias) * arc;
  const z: number = mix(back, front, (1 + face) / 2) + bias * face;
  const y: number = height + (1 - sweep) * FIT.boot.bias * Math.sin(turn * 2 + height / (f.pitch * 2));
  const point = new Vector3(FIT.axis + x, y, z);
  const knee = FIT.knee;
  if (height > knee.join) {
    const arcs: number = knee.radii.length - 1;
    const u: number = turn / (2 * Math.PI) * arcs;
    const i: number = Math.min(arcs - 1, Math.floor(u));
    const radius: number = mix(need(knee.radii[i], 'knee'), need(knee.radii[i + 1], 'knee'), u - i) + (hem ?? knee.ease);
    const rim = new Vector3(FIT.axis + arc * radius, y, knee.centre + face * radius);
    point.lerp(rim, smooth(knee.join, knee.hem, height));
  }
  return point.multiplyScalar(MM);
}

function loft(sections: readonly Section[], count: number, point: (section: Section, turn: number) => Vector3): Grid {
  return sections.map((section: Section): Vector3[] => steps(count).map((u: number): Vector3 => point(section, radians(FIT.turn * u))));
}

function cut(material: string, grid: Grid, colours: readonly string[], facing: 1 | -1 = -1, followGrain: boolean = false): BootCut {
  const cloth = sheet(material, { grid, facing }, material === 'lining' ? FIT.weave : FIT.repeat);
  if (followGrain) {
    const distance: number[] = [];
    for (const [index, row] of grid.entries()) for (const [i, point] of row.entries()) {
      const length: number = (distance[i] ?? 0) + (index === 0 ? 0 : point.distanceTo(need(grid[index - 1]?.[i], 'section')));
      distance[i] = length;
      cloth.uvs[(index * row.length + i) * 2 + 1] = length * FIT.repeat;
    }
  }
  const tones: number[] = [];
  for (const [index, row] of grid.entries()) {
    const tone = new Color(need(colours[index] ?? colours[0], 'dye'));
    for (let i: number = 0; i < row.length; i++) tones.push(tone.r, tone.g, tone.b);
  }
  return { cloth, colours: tones };
}

function surface(grid: Grid, [angle, row]: Mark, lift: number): Vector3 {
  const cells: number = need(grid[0], 'ring').length - 1;
  const u: number = (angle / FIT.turn + 1) % 1 * cells;
  const i: number = Math.floor(u);
  const j: number = Math.floor(row);
  const du: number = u - i;
  const dv: number = row - j;
  const lower = need(grid[j], 'lower ring');
  const upper = need(grid[j + 1], 'upper ring');
  const right = need(lower[i + 1], 'right');
  const left = need(upper[i], 'left');
  const at: Vector3 = du + dv <= 1
    ? need(lower[i], 'lower').clone().multiplyScalar(1 - du - dv).addScaledVector(right, du).addScaledVector(left, dv)
    : need(upper[i + 1], 'upper').clone().multiplyScalar(du + dv - 1).addScaledVector(right, 1 - dv).addScaledVector(left, 1 - du);
  const cap = FIT.toeCap;
  const slope: number = smooth(cap.start, cap.tip, row) * (1 - smooth(cap.tip, cap.end, row));
  return at.addScaledVector(new Vector3(Math.sin(radians(angle)), slope, Math.cos(radians(angle))), lift * MM);
}

function ribbon(grid: Grid, material: string, colour: string, a: Edge, b: Edge, count: number, lift: number, facing: 1 | -1 = -1): BootCut {
  const strip: Grid = steps(count).map((v: number): Vector3[] => {
    const [left, bottom] = a(v);
    const [right, top] = b(v);
    return [
      surface(grid, [left, bottom], lift),
      surface(grid, [mix(left, right, 0.5), mix(bottom, top, 0.5)], lift),
      surface(grid, [right, top], lift),
    ];
  });
  return cut(material, strip, [colour], facing);
}

function hose(): BootCut[] {
  const calf: Grid = loft(CUT, FIT.calfPanels, twill);
  const s = FIT.seam;
  const edge = (offset: number): Edge => (v: number): Mark => [s.side + s.lean * Math.sin(v * Math.PI) + offset, mix(1, CUT.length - 2, v)];
  return [
    cut('lining', calf, CUT.map((row: Section): string => row[4])),
    ribbon(calf, 'lining', C.seam, edge(-s.half), edge(s.half), CUT.length - 3, s.depth),
  ];
}

function toeSeam(upper: Grid): BootCut[] {
  const c = FIT.toeCap;
  const edge = (offset: number): Edge => (u: number): Mark => {
    const at: number = 2 * u - 1;
    const ridge: number = c.tip + c.curve * Math.sin(Math.abs(at) * Math.PI);
    return [c.span * at, mix(ridge, c.base, at ** 4) + offset];
  };
  return [
    ribbon(upper, 'strap', C.shadow, edge(-c.width), edge(c.width), c.panels, c.depth, 1),
    ribbon(upper, 'strap', C.welt, edge(-c.width), edge(0), c.panels, c.depth + c.width, 1),
  ];
}

function laces(upper: Grid): BootCut[] {
  const l = FIT.lace;
  const parts: BootCut[] = [];
  for (const side of [-1, 1]) {
    const along = (offset: number): Edge => (v: number): Mark => [side * l.angle + offset, mix(l.base, l.top, v)];
    parts.push(ribbon(upper, 'strap', C.inset, along(-l.edge), along(l.edge), l.steps * 2, l.rise / 2));
    for (let i: number = 0; i < l.count; i++) {
      const row: number = l.start + i * l.pitch;
      const cord = (offset: number): Vector3[] => steps(l.steps).map((u: number): Vector3 => {
        const arch: number = 1 - Math.abs(u * 2 - 1) ** 2;
        const lift: number = l.rise + side * l.bevel * arch - l.fold * offset ** 2;
        const at: Mark = [mix(-l.angle, l.angle, u), row + side * l.twist * (u - 0.5) + offset * l.width];
        return surface(upper, at, lift);
      });
      const colour: string = side > 0 ? C.lace : C.welt;
      parts.push(cut('strap', [cord(-1), cord(0), cord(1)], [C.shadow, colour, C.polished]));
      const clasp = (offset: number): Vector3[] => [-1, 0, 1].map((u: number): Vector3 => surface(upper, [
        side * l.angle + u * l.edge * l.bevel * (1 - Math.abs(offset)), row + l.twist / 2 + offset * l.rivet,
      ], l.rise + l.bevel * (1 - u * u) - Math.abs(offset) * l.rise));
      parts.push(cut('trim', [clasp(-1), clasp(0), clasp(1)], [C.welt, C.brass, C.welt]));
    }
  }
  return parts;
}

function line(path: readonly Mark[], axis: number, side: number, offset: number): Edge {
  const [first, last] = [need(path[0], 'start'), need(path.at(-1), 'end')];
  return (v: number): Mark => {
    const row: number = mix(first[1], last[1], v);
    let low: Mark = first;
    for (const high of path.slice(1)) {
      if (row <= high[1]) {
        const angle: number = mix(low[0], high[0], (row - low[1]) / (high[1] - low[1]));
        return [axis + side * angle + offset, row];
      }
      low = high;
    }
    return [axis + side * last[0] + offset, row];
  };
}

function inlays(upper: Grid): BootCut[] {
  const d = FIT.inlay;
  const parts: BootCut[] = [];
  for (const side of [-1, 1]) {
    const stroke = (path: readonly Mark[], axis: number, half: number, material: string, tint: string, height: number): BootCut =>
      ribbon(upper, material, tint, line(path, axis, side, -half), line(path, axis, side, half), FIT.panels / 2, height);
    parts.push(stroke(d.outer, 0, d.inset, 'strap', C.quarter, d.lift / 2));
    parts.push(stroke(d.outer, 0, d.border, 'trim', C.brass, d.trim));
    parts.push(stroke(d.inner, 0, d.edge, 'strap', C.welt, d.lift));
    parts.push(stroke(d.arrow, d.heel, d.border, 'trim', C.brass, d.trim));
  }
  const lozenge = (path: readonly Mark[], fill: string, lift: number): BootCut =>
    ribbon(upper, 'trim', fill, line(path, d.heel, -1, 0), line(path, d.heel, 1, 0), FIT.panels / 3, lift);
  parts.push(lozenge(d.gem, C.inset, d.lift), lozenge(d.spark, C.enamel, d.trim));
  return parts;
}

function boot(): BootCut[] {
  const upper: Grid = loft(LAST, FIT.panels, leather);
  return [cut('strap', upper, LAST.map((row: Section): string => row[4]), -1, true), ...toeSeam(upper), ...laces(upper), ...inlays(upper), ...hose()];
}

export function travellerBoots(): BootCut[] {
  return boot().flatMap(({ cloth, colours }: BootCut): BootCut[] => [{ cloth, colours }, { cloth: mirrored(cloth), colours }]);
}
