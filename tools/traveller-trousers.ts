import { Color, Vector3 } from 'three';
import { smooth } from './mage-cloth-shape.ts';
import { bothSides, mix, sheet, steps, type Grid } from './mage-tailor.ts';
import { blended, evened, type Shares } from './mage-worn-parts.ts';
import type { BootCut } from './traveller-boots.ts';

type Section = readonly [height: number, inside: number, outside: number, back: number, front: number, rise?: number];

interface Fold {
  readonly ridges: readonly [number, number];
  readonly hollow: readonly [number, number];
  readonly angle: number;
  readonly depth: number;
}

const MM: number = 0.001;
const CUT = {
  panels: 60, repeats: 6.5, knee: [0.462, 0.627], hip: [0.684, 0.776], inside: 0.014,
  cloth: '#444349', inset: '#2c2d36', stitch: '#786654', seam: '#22212a',
  dart: { width: 0.064, pitch: 0.004, edge: 0.83, line: 0.52, start: 230, end: 958 },
  cuff: { lip: [178, 217], fall: 238, end: 299, skew: 3, slope: 12.4, depth: 2.2, pitch: 5.5, slant: 2.1 },
  weave: { fadeIn: [188, 248], fadeOut: [818, 842], depth: 0.78, pitch: 10, slant: 3 },
  piping: { inset: 0.47, ankle: 0.48, waist: 0.52, taper: 0.21, knee: [515, 60], turn: 0.029, start: 312,
    length: 101, notch: 0.014, notchAt: [620, 45], show: 320, hide: 811, line: 3, thread: 2, border: 4 },
  compression: { low: [-14, 10], high: [16, 12], crease: 9, depth: 1.25 },
  tension: { ridges: [45, 15], hollow: [61, 11], angle: 46 },
  quad: { ridges: [618, 19], hollow: [601, 12], angle: 37, depth: 3.2 },
  shin: { ridges: [484, 15], hollow: [469, 10], angle: -26, depth: 2.7 },
  thigh: { ridges: [794, 17], hollow: [812, 12], angle: -38, depth: 2.9 },
  thread: { base: 0.34, thigh: [689, 38], high: 0.54, calf: [330, 34], low: 0.46 },
  tone: { fold: 0.027, grain: 0.023, tuck: 0.038, highlight: 0.08, shade: 0.22, lip: [180, 225] },
  shaping: { under: 444, back: 533, over: 678, bend: 18, diagonal: 13, pinch: 5, taper: 3.1 },
} as const;

const LEG: readonly Section[] = [
  [164, 57, 125, -100, -19], [181, 55, 127, -102, -16], [196, 54, 128, -103, -15], [210, 53, 129, -104, -14],
  [219, 52, 130, -106, -13], [228, 51, 131, -108, -13], [237, 50, 132, -110, -12], [246, 49, 133, -112, -11],
  [255, 48, 134, -114, -11], [266, 47, 136, -115, -11], [279, 45, 139, -120, -10], [298, 43, 144, -127, -8],
  [318, 38, 150, -135, -6], [339, 33, 155, -142, -3], [360, 30, 158, -146, 0], [378, 29, 159, -147, 2],
  [397, 29, 159, -145, 4], [414, 30, 158, -141, 6], [430, 31, 156, -135, 8], [445, 33, 154, -129, 10],
  [458, 35, 153, -124, 11], [471, 36, 152, -119, 14], [484, 37, 152, -115, 16], [495, 37, 152, -111, 19],
  [505, 37, 153, -108, 22], [515, 36, 154, -107, 26], [525, 35, 155, -105, 30], [535, 34, 156, -104, 34],
  [545, 33, 157, -105, 37], [555, 33, 158, -106, 40], [566, 32, 159, -108, 41], [577, 31, 160, -110, 42],
  [589, 31, 161, -112, 42], [601, 29, 162, -114, 41], [614, 27, 163, -116, 41], [628, 25, 164, -117, 42],
  [644, 24, 165, -118, 43], [662, 23, 166, -119, 44], [685, 21, 166, -120, 46], [710, 19, 166, -121, 48],
  [736, 17, 165, -122, 49], [764, 14, 164, -123, 50], [790, 12, 163, -124, 51], [811, 9, 162, -125, 52],
  [829, 5, 162, -126, 53], [842, 0, 162, -127, 54], [850, 0, 162, -127, 55, 0.3],
  [862, 0, 161, -128, 57, 0.56], [879, 0, 160, -130, 60, 0.77], [899, 0, 158, -133, 65, 0.91],
  [924, 0, 155, -136, 70, 1], [951, 0, 152, -140, 74, 1], [976, 0, 148, -141, 74, 1],
  [1001, 0, 144, -137, 73, 1], [1028, 0, 140, -130, 71, 1], [1052, 0, 135, -124, 69, 1],
];

function crease(y: number, centre: number, width: number): number {
  return Math.exp(-(((y - centre) / width) ** 2));
}

function folds(y: number, side: number, face: number): number {
  const f = CUT.shaping;
  const rear: number = (1 - face) / 2;
  const bend: number = f.back + side * f.bend;
  const c = CUT.compression;
  const t = CUT.tension;
  const compression: number = crease(y - bend, ...c.low) + crease(y - bend, ...c.high) - c.depth * crease(y, bend, c.crease);
  const tension: number = crease(y - bend + side * t.angle, ...t.ridges) - crease(y - bend + side * t.angle, ...t.hollow);
  const front: number = [CUT.quad, CUT.shin, CUT.thigh].reduce((sum: number, line: Fold): number => {
    const at: number = y - side * line.angle;
    return sum + line.depth * (crease(at, ...line.ridges) - crease(at, ...line.hollow));
  }, 0);
  return f.pinch * rear ** 2 * compression + f.taper * tension * rear + front * (1 - rear);
}

function panel(height: number, u: number): number {
  const d = CUT.dart;
  const p = CUT.piping;
  const width: number = d.width * (p.ankle + p.waist * smooth(d.start, d.end, height) - p.taper * crease(height, ...p.knee));
  const shift: number = p.turn * Math.sin((height - p.start) / p.length) - p.notch * crease(height, ...p.notchAt);
  const center: number = p.inset + shift;
  const t: number = u * CUT.panels - CUT.panels / 2;
  const outside: number = CUT.panels / 2 - p.border;
  if (t < -p.border) return mix(0, center - width, (t + CUT.panels / 2) / outside);
  if (t > p.border) return mix(center + width, 1, (t - p.border) / outside);
  return center + Math.sign(t) * (width + (Math.abs(t) - p.line) * d.pitch);
}

function point([height, inner, outer, back, front, rise = 0]: Section, u: number, dye: number[]): Vector3 {
  const phase: number = panel(height, u) * Math.PI;
  const side: number = -Math.cos(2 * phase);
  const face: number = Math.sin(2 * phase);
  const { dart, piping, weave, cuff, tone: dyeing } = CUT;
  const step: number = Math.round(Math.abs(u - 0.5) * CUT.panels);
  const cloth: number = smooth(...weave.fadeIn, height) * (1 - smooth(...weave.fadeOut, height));
  const detail: number = smooth(dart.start, piping.show, height) * (1 - smooth(piping.hide, dart.end, height));
  const fold: number = folds(height, side, face) * cloth;
  const gather: number = (1 - smooth(cuff.fall, cuff.end, height)) * smooth(...cuff.lip, height);
  const seam: number = step === piping.line ? -dart.line : step === piping.thread || step === piping.border ? dart.edge : 0;
  const grain: number = weave.depth * Math.sin(height / weave.pitch + side * weave.slant + face) * cloth;
  const tuck: number = cuff.depth * Math.sin(height / cuff.pitch + side * cuff.slant + face) * gather;
  const offset: number = fold + grain + seam * detail + tuck;
  const x: number = mix(mix(inner, outer, (1 + side) / 2), outer * Math.sin(phase), rise) + offset * side;
  const z: number = mix(back, front, (1 + mix(face, Math.cos(phase), rise)) / 2) + offset * face;
  const bend: number = smooth(CUT.shaping.under, CUT.shaping.back, height) * (1 - smooth(CUT.shaping.back, CUT.shaping.over, height));
  const y: number = height + gather * CUT.cuff.skew * Math.sin(4 * phase + height / CUT.cuff.slope)
    + bend * (side * CUT.shaping.diagonal + face * 4);
  const trim: string = step === piping.line ? CUT.seam : step === piping.thread ? CUT.stitch : CUT.inset;
  const t = CUT.thread;
  const thread: number = t.base + t.high * crease(height, ...t.thigh) + t.low * crease(height, ...t.calf);
  const tone = new Color(CUT.cloth).lerp(new Color(trim), step <= piping.line ? detail * (step === piping.thread ? thread : 1) : 0);
  const shade: number = 1 + fold * dyeing.fold + grain * dyeing.grain + tuck * dyeing.tuck
    + dyeing.highlight * face * cloth - dyeing.shade * (1 - smooth(...dyeing.lip, y));
  dye.push(tone.r * shade, tone.g * shade, tone.b * shade);
  return new Vector3(x, y, z).multiplyScalar(MM);
}

export function trousers(): BootCut {
  const dye: number[] = [];
  const grid: Grid = LEG.map((section: Section): Vector3[] => steps(CUT.panels).map((u: number): Vector3 => point(section, u, dye)));
  const half = sheet('lining', { grid, facing: -1 }, CUT.repeats);
  return { cloth: bothSides(half), colours: [...dye, ...dye] };
}

export function trouserWeights(waist: (at: Vector3) => Shares): (at: Vector3) => Shares {
  const hold = evened(waist, CUT.inside);
  return (at: Vector3): Shares => {
    const side: string = at.x > 0 ? 'l' : 'r';
    const thigh: number = smooth(...CUT.knee, at.y);
    const legs: Shares = new Map([['calf_' + side, 1 - thigh], ['thigh_' + side, thigh]]);
    if (at.y <= CUT.hip[0]) return legs;
    return blended(legs, hold(at), smooth(...CUT.hip, at.y));
  };
}
