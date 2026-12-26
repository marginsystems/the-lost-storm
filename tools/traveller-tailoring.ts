import { smooth } from './mage-cloth-shape.ts';

export interface Thread {
  r: number;
  g: number;
  b: number;
  rough: number;
  metal: number;
  relief: number;
}

type Dye = readonly [number, number, number];

const DYES = {
  marine: [57, 113, 135],
  wool: [53, 80, 103],
  facing: [39, 59, 76],
  edge: [27, 31, 36],
  flax: [213, 185, 134],
  thread: [201, 145, 74],
  steel: [159, 185, 190],
  brass: [226, 176, 108],
  hide: [132, 74, 48],
  binding: [73, 46, 37],
  boot: [135, 79, 51],
  toe: [76, 50, 44],
  canvas: [200, 198, 185],
  leg: [89, 97, 108],
} as const;

const CUT = {
  pitch: 12, stitch: 3.9, silk: 0.98, welt: 2.05, recess: 4.7, piping: 2.25, broad: 6.5,
  cord: 3.4, interval: 10, chevron: 33, border: 22,
  diamondX: 55, diamondY: 78, pad: 3.7, thread: 1.1,
  overlap: 43, facing: 85, side: 145, lapelRise: 1382, lapelSlope: 0.43,
  yoke: 1323, sweep: 0.49, sleeveEnd: 490, sleeveStart: 324, elbow: 1456,
  belt: 1210, separation: 55, beltWelt: 16, waist: 131, leg: 94, knee: 563, ankle: 124, sole: 34,
  toe: 79, bootTop: 489, bootLip: 22, cuff: 340,
  centre: -49, fly: 44, grain: 46,
  hem: 991, hemSlope: 0.136, tunicHem: 981, tunicYoke: 1352,
  linen: 0.78, wild: 0.25, roughBlend: 0.18,
} as const;

function shade(p: Thread, scale: number): void {
  p.r *= scale;
  p.g *= scale;
  p.b *= scale;
}

function dye(p: Thread, swatch: Dye, factor: number): void {
  p.r += (swatch[0] - p.r) * factor;
  p.g += (swatch[1] - p.g) * factor;
  p.b += (swatch[2] - p.b) * factor;
}

function band(at: number, radius: number): number {
  return 1 - smooth(radius - 1, radius + 1, Math.abs(at));
}

function repeat(at: number, step: number): number {
  return at - Math.round(at / step) * step;
}

function seam(p: Thread, distance: number, along: number, fine: boolean = false): void {
  if (Math.abs(distance) > CUT.interval) return;
  const ditch: number = band(distance, CUT.recess);
  const welt: number = band(distance, CUT.welt);
  const tack: number = band(distance, CUT.silk) * band(repeat(along, CUT.pitch), CUT.stitch);
  shade(p, 1 - 0.39 * ditch + 0.21 * welt);
  dye(p, DYES.flax, (fine ? 0.33 : 0.7) * tack);
  p.relief += 0.66 * welt + 0.44 * tack - 0.68 * ditch;
  p.rough -= 0.1 * tack;
}

function braid(p: Thread, distance: number, along: number): void {
  if (Math.abs(distance) > CUT.border) return;
  const piping: number = band(distance, CUT.piping);
  const inner: number = band(distance - CUT.interval, CUT.silk);
  const chain: number = band(distance - CUT.broad - CUT.cord * Math.cos(along * 2 * Math.PI / CUT.chevron), CUT.silk);
  const backing: number = band(distance - CUT.recess, CUT.broad + CUT.piping);
  dye(p, DYES.edge, backing * 0.65);
  dye(p, DYES.thread, Math.max(piping, 0.86 * inner, 0.72 * chain));
  p.metal += 0.36 * piping;
  p.rough -= 0.22 * piping + 0.12 * chain;
  p.relief += 0.83 * piping + 0.42 * (chain + inner) - 0.42 * backing;
}

function quilting(p: Thread, x: number, y: number, strength: number): void {
  const u: number = x / CUT.diamondX;
  const v: number = y / CUT.diamondY;
  const d: number = Math.min(Math.abs(repeat(u + v, 1)), Math.abs(repeat(u - v, 1))) * CUT.diamondX;
  const rise: number = smooth(0, CUT.pad * 3, d);
  const stitch: number = band(d, CUT.thread) * band(repeat(y, CUT.pitch), CUT.stitch);
  p.relief += strength * (1.5 * rise + 0.32 * stitch);
  shade(p, 1 + strength * (0.29 * rise - 0.19));
  dye(p, DYES.flax, strength * stitch * 0.17);
}

function waistcoat(p: Thread, x: number, y: number, z: number, peasant: boolean): void {
  const front: boolean = z > CUT.centre;
  const facing: number = CUT.facing + Math.max(0, y - CUT.lapelRise) * CUT.lapelSlope;
  const panel: number = y - (peasant ? CUT.tunicYoke : CUT.yoke) - CUT.sweep * x;
  const turn: number = y - (peasant ? CUT.tunicHem : CUT.hem) + CUT.hemSlope * x;
  const across: number = x + Math.abs(z - CUT.centre) * 0.15;
  const side: number = smooth(CUT.side, CUT.side + CUT.border, across);
  const dark: number = front ? smooth(facing - CUT.border, facing, x) : 1;
  const piping: number = smooth(-CUT.welt, CUT.welt, panel);
  const bound: number = smooth(-CUT.welt, CUT.welt, turn);
  if (peasant) {
    shade(p, 1.06 - side * 0.17);
    dye(p, DYES.wool, piping * 0.32);
    dye(p, DYES.binding, (1 - bound) * 0.5);
    seam(p, turn, across);
    if (front) seam(p, x - CUT.fly, y, true);
    seam(p, panel, across);
    return;
  }
  dye(p, DYES.facing, (1 - dark) * 0.54 + side * 0.27);
  dye(p, DYES.wool, (1 - piping) * 0.71);
  dye(p, DYES.edge, (1 - bound) * 0.52);
  quilting(p, across, y, (1 - piping) * (0.45 + 0.4 * side));
  if (front) {
    seam(p, x - CUT.overlap, y);
    seam(p, x - facing, y, true);
  } else seam(p, x - CUT.side, y, true);
  braid(p, -panel, across);
  braid(p, turn, across);
}

function boot(p: Thread, x: number, y: number, z: number, peasant: boolean): void {
  const arc: number = Math.atan2(x - CUT.leg, z + CUT.grain) * CUT.grain;
  const cap: number = z - CUT.toe - Math.abs(x - CUT.leg) * 0.55;
  const top: number = (peasant ? CUT.cuff : CUT.bootTop) - y + 0.19 * (z + CUT.grain);
  const ankle: number = y - CUT.ankle + (z + CUT.grain) * 0.26;
  dye(p, DYES.toe, smooth(-CUT.welt, CUT.welt, cap) * (1 - smooth(CUT.ankle, CUT.ankle + CUT.cord, y)));
  dye(p, DYES.binding, 0.64 * (1 - smooth(-CUT.welt, CUT.welt, top)));
  dye(p, DYES.binding, 0.68 * band(ankle, CUT.bootLip));
  dye(p, DYES.edge, 0.85 * (1 - smooth(CUT.sole - CUT.welt, CUT.sole + CUT.welt, y)));
  if (y < CUT.ankle) seam(p, cap, x);
  if (y > CUT.ankle) seam(p, Math.abs(arc) - CUT.grain, y, true);
  braid(p, top, arc);
  seam(p, Math.abs(ankle) - CUT.bootLip, arc);
  seam(p, y - CUT.sole, arc);
}

function breeches(p: Thread, x: number, y: number, z: number): void {
  const angle: number = Math.atan2(x - CUT.leg, z + CUT.grain);
  const arc: number = angle * CUT.grain;
  const guard: number = y - CUT.knee;
  const border: number = Math.abs(guard + Math.abs(arc) * 0.32) + 0.7 * Math.abs(arc) - CUT.facing;
  dye(p, DYES.facing, 0.37 * smooth(CUT.diamondX, CUT.diamondX + CUT.piping, Math.abs(arc)));
  dye(p, DYES.binding, 0.42 * (1 - smooth(-CUT.piping, CUT.piping, border)));
  quilting(p, arc, guard, (1 - smooth(-CUT.recess, 0, border)) * 0.6);
  seam(p, border, arc, true);
  seam(p, arc - CUT.diamondX, y, true);
}

function sleeves(p: Thread, x: number, y: number, z: number): void {
  const arc: number = CUT.grain * Math.atan2(y - CUT.elbow, z + CUT.grain);
  const cuff: number = CUT.sleeveEnd - x;
  const high: number = x - CUT.sleeveStart + (y - CUT.elbow) * 0.33;
  dye(p, DYES.binding, 0.72 * (1 - smooth(-CUT.welt, CUT.welt, cuff)));
  quilting(p, arc, x, 0.62 * smooth(0, CUT.border, cuff));
  braid(p, cuff, arc);
  seam(p, high, arc);
}

function hide(p: Thread, name: string, wear: number): void {
  const bootPart: boolean = name.endsWith('_Feet');
  const belt: boolean = name.startsWith('Ranger_Belt');
  const base: number = p.r;
  dye(p, bootPart ? DYES.boot : DYES.hide, 0.69);
  shade(p, Math.min(1.46, 0.41 + base * 0.0067) * (belt ? 1.34 : 1));
  p.rough = 0.55 + 0.14 * wear;
}

export function tailor(p: Thread, name: string, x: number, y: number, z: number, fibre: number, wear: number): void {
  const originalRoughness: number = p.rough;
  const metal: boolean = p.metal > 0.5;
  const peasant: boolean = name.startsWith('Peasant');
  const woven: boolean = peasant ? p.r > 87 && p.b > 62 && p.b > p.r * 0.62 : p.g > p.r + 3;
  const legs: boolean = name.endsWith('_Legs');
  const cloth: boolean = legs || woven;
  const bright: number = Math.max(p.r, p.g, p.b);
  if (metal) {
    dye(p, name.endsWith('_Pauldron') ? DYES.steel : DYES.brass, 0.81);
    shade(p, 0.71 + bright * 0.0017);
    p.rough = 0.34 + 0.09 * wear;
    p.metal = 0.68;
  } else if (cloth) {
    const color: Dye = legs ? DYES.leg : peasant ? DYES.canvas : DYES.marine;
    const value: number = peasant && !legs ? 0.42 + bright * 0.0035 : 0.68 + Math.min(0.67, bright * (legs ? 0.0105 : 0.0049));
    dye(p, color, 0.93);
    shade(p, value);
    p.rough = 0.85 + 0.08 * wear;
  } else hide(p, name, wear);
  if (!metal) {
    if (name.endsWith('_Body')) waistcoat(p, x, y, z, peasant);
    if (name.endsWith('_Arms') && (cloth || peasant)) sleeves(p, x, y, z);
    if (name.endsWith('_Feet')) boot(p, x, y, z, peasant);
    if (legs) breeches(p, x, y, z);
    if (name.startsWith('Ranger_Belt')) {
      const waist: number = CUT.belt - (name.endsWith('2') ? CUT.separation : 0);
      seam(p, Math.abs(y - waist) - CUT.beltWelt, Math.atan2(x, z) * CUT.waist);
    }
  }
  p.rough += (originalRoughness - p.rough) * CUT.roughBlend;
  const fabric: number = cloth ? CUT.linen : CUT.wild;
  shade(p, 1 + 0.067 * fibre * fabric + 0.048 * wear);
  p.relief += 0.31 * fibre * fabric + wear * (metal ? 0.023 : cloth ? 0.062 : 0.164);
}
