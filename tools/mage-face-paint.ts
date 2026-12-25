import type { Point } from './mage-face-shape.ts';
import { softBrow } from './mage-face-soft.ts';

export type Rgb = readonly [r: number, g: number, b: number];

export const FACE_PAINT = {
  skin: [254, 232, 219],
  centre: [255, 240, 229],
  contour: [0.9, 0.75, 0.73],
  blush: [1, 0.67, 0.7],
  shade: [0.86, 0.68, 0.64],
  lid: [0.68, 0.39, 0.49],
  liner: [39, 15, 27],
  crease: [0.62, 0.33, 0.4],
  copper: [255, 190, 116],
  upperLip: [173, 44, 70],
  lowerLip: [226, 75, 100],
  seam: [103, 20, 43],
  gloss: [255, 214, 208],
  brow: [106, 42, 37],
  browTip: [176, 86, 55],
  browSkin: [0.84, 0.66, 0.58],
  lash: [23, 10, 21],
  beautyMark: [90, 47, 46],
  sclera: [252, 249, 247],
  scleraShade: [0.8, 0.77, 0.83],
  scleraCorner: [1, 0.84, 0.8],
} as const;

export const LIPS = { half: 0.0145, seam: 1.3246, upper: 0.0043, lower: 0.0054, soft: 0.0006 } as const;
export const LID = { inner: 0.0185, outer: 0.0562, innerY: 1.3812, peak: 1.3893, outerY: 1.3842, peakAt: 0.42, lower: 1.3681 } as const;

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function smoothstep(from: number, to: number, value: number): number {
  const t: number = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

function hash(x: number, y: number): number {
  const raw: number = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return raw - Math.floor(raw);
}

export function noise(x: number, y: number): number {
  const ix: number = Math.floor(x);
  const iy: number = Math.floor(y);
  const fx: number = smoothstep(0, 1, x - ix);
  const fy: number = smoothstep(0, 1, y - iy);
  const top: number = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
  const low: number = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
  return top + (low - top) * fy;
}

function mix(from: Rgb, to: Rgb, share: number): Rgb {
  const t: number = clamp(share);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}

function tint(color: Rgb, by: Rgb, share: number): Rgb {
  const t: number = clamp(share);
  return [color[0] * (1 + (by[0] - 1) * t), color[1] * (1 + (by[1] - 1) * t), color[2] * (1 + (by[2] - 1) * t)];
}

function blob(x: number, y: number, at: readonly [number, number], size: readonly [number, number], turn: number = 0): number {
  const c: number = Math.cos(turn);
  const s: number = Math.sin(turn);
  const dx: number = x - at[0];
  const dy: number = y - at[1];
  return Math.exp(-(((dx * c + dy * s) / size[0]) ** 2) - ((dy * c - dx * s) / size[1]) ** 2);
}

export function lidLine(across: number): number {
  const along: number = clamp((across - LID.inner) / (LID.outer - LID.inner));
  if (along < LID.peakAt) return LID.innerY + (LID.peak - LID.innerY) * Math.sin((along / LID.peakAt) * Math.PI / 2);
  const past: number = (along - LID.peakAt) / (1 - LID.peakAt);
  return LID.peak + (LID.outerY - LID.peak) * past * past;
}

export function lipShare(across: number, y: number): readonly [upper: number, lower: number] {
  const along: number = across / LIPS.half;
  const corner: number = smoothstep(1.1, 0.95, along);
  const taper: number = Math.sqrt(Math.max(0, 1 - along ** 2));
  const bow: number = 1 - 0.24 * Math.exp(-((along / 0.14) ** 2)) + 0.11 * Math.exp(-(((along - 0.25) / 0.16) ** 2));
  const top: number = LIPS.seam + LIPS.upper * taper ** 1.25 * bow;
  const bottom: number = LIPS.seam - LIPS.lower * taper ** 1.05;
  const upper: number = smoothstep(top + LIPS.soft, top - LIPS.soft, y) * smoothstep(LIPS.seam - LIPS.soft, LIPS.seam, y);
  const lower: number = smoothstep(bottom - LIPS.soft, bottom + LIPS.soft, y) * (1 - smoothstep(LIPS.seam - LIPS.soft, LIPS.seam, y));
  return [upper * corner, lower * corner];
}

function paintLips(color: Rgb, across: number, y: number): Rgb {
  const p = FACE_PAINT;
  const [upper, lower] = lipShare(across, y);
  const lines: number = 0.94 + 0.12 * noise(across * 3400, y * 260);
  const upperTone: Rgb = mix(p.upperLip, p.lowerLip, 0.68 * smoothstep(LIPS.seam + 0.0006, LIPS.seam + LIPS.upper, y));
  const lowerTone: Rgb = mix(p.upperLip, p.lowerLip, 0.18 + 0.82 * blob(across, y, [0, LIPS.seam - 0.0035], [0.0085, 0.003]));
  let painted: Rgb = mix(color, tint(upperTone, [lines, lines, lines], 1), upper * 0.92);
  painted = mix(painted, tint(lowerTone, [lines, lines, lines], 1), lower * 0.88);
  painted = mix(painted, p.gloss, lower * 0.4 * blob(across, y, [0.0026, LIPS.seam - 0.0031], [0.0034, 0.00065]));
  const seam: number = Math.exp(-(((y - LIPS.seam) / 0.0004) ** 2)) * smoothstep(LIPS.half * 1.04, LIPS.half * 0.8, across);
  painted = mix(painted, p.seam, seam * 0.8);
  return tint(painted, p.shade, 0.42 * blob(across, y, [0, LIPS.seam - 0.0072], [0.0075, 0.0016]) + 0.3 * blob(across, y, [LIPS.half + 0.0004, LIPS.seam - 0.0002], [0.0016, 0.0013]));
}

export function lidShare(across: number, travel: number): number {
  return clamp(travel / Math.max(0.004, lidLine(across) - LID.lower));
}

function paintEyes(color: Rgb, across: number, y: number, travel: number): Rgb {
  const p = FACE_PAINT;
  const above: number = (y - lidLine(across)) * 1000;
  const along: number = (across - LID.inner) / (LID.outer - LID.inner);
  const within: number = smoothstep(-0.14, 0.08, along) * smoothstep(1.34, 0.98, along);
  const drawn: number = lidShare(across, travel);
  const onLid: number = smoothstep(0.01, 0.12, drawn);
  const fade: number = Math.exp(-((Math.max(0, above) / (3.4 + 1.8 * clamp(along))) ** 1.6)) * smoothstep(-3, 0, above);
  const smoke: number = within * (0.42 + 0.49 * smoothstep(0.3, 0.95, along)) * (fade + (0.41 + 0.49 * drawn - fade) * onLid);
  let painted: Rgb = tint(color, p.lid, smoke);
  const foil: number = blob(along, above, [0.32, 1.8], [0.24, 1.5]) * (0.4 + 0.6 * noise(across * 2100, y * 2100));
  painted = mix(painted, p.copper, 0.72 * foil);
  const crease: number = Math.exp(-(((above - 4.4) / 0.75) ** 2)) * (1 - onLid) * smoothstep(0.02, 0.3, along) * smoothstep(1.08, 0.82, along);
  painted = tint(painted, p.crease, crease * 0.62);
  painted = mix(painted, [255, 246, 238], 0.35 * blob(across, y, [0.044, 1.3985], [0.0095, 0.0022], 0.05));
  painted = mix(painted, p.liner, 0.9 * smoothstep(0.88, 0.97, drawn));
  const tail: number = across - LID.outer;
  const width: number = 0.0019 - 0.0016 * smoothstep(0, 0.0072, tail);
  const wing: number = Math.exp(-(((y - (LID.outerY + tail * 0.74)) / width) ** 2)) * smoothstep(-0.004, 0, tail) * smoothstep(0.0078, 0.005, tail);
  painted = mix(painted, p.liner, wing * 0.9 * (1 - onLid));
  const below: number = (LID.lower - y) * 1000;
  const under: number = smoothstep(0.1, 0.4, along) * smoothstep(0.98, 0.72, along) * (1 - onLid);
  painted = tint(painted, p.lid, under * 0.4 * smoothstep(-1.6, 0, below) * Math.exp(-((Math.max(0, below) / 1.1) ** 2)));
  return tint(painted, p.blush, 0.12 * under * Math.exp(-(((below - 3.6) / 2.4) ** 2)));
}

export function browColor([x, y]: Point): Rgb {
  const across: number = Math.abs(x);
  const tip: number = smoothstep(0.029, 0.019, across);
  const hair: number = noise(across * 3100 - (y - softBrow(across)) * 2700, y * 580);
  return mix(FACE_PAINT.brow, FACE_PAINT.browTip, 0.48 * tip + 0.54 * hair);
}

function paintBrowShade(color: Rgb, across: number, y: number): Rgb {
  const along: number = clamp((across - 0.0175) / 0.036);
  const strokes: number = 0.6 + 0.4 * noise(across * 2600 + y * 900, y * 420);
  const share: number = Math.exp(-(((y - softBrow(across)) / (0.0019 - 0.0007 * along)) ** 2)) * smoothstep(0.0145, 0.0215, across) * smoothstep(0.056, 0.049, across);
  return tint(color, FACE_PAINT.browSkin, share * strokes);
}

export function skinColor([x, y, z]: Point, travel: number): Rgb {
  const p = FACE_PAINT;
  const across: number = Math.abs(x);
  const front: number = smoothstep(0.012, 0.045, z);
  const grain: number = 0.988 + 0.024 * noise(x * 900 + 40, y * 900);
  let color: Rgb = mix(p.skin, p.centre, front * blob(across, y, [0, 1.372], [0.046, 0.05]));
  color = tint(color, [grain, grain, grain], 1);
  color = tint(color, p.contour, 0.3 * blob(across, y, [0.05, 1.3345], [0.018, 0.0075], 0.62) + 0.35 * blob(across, y, [0.066, 1.405], [0.012, 0.03]));
  color = tint(color, p.blush, front * 0.47 * blob(across, y, [0.04, 1.3548], [0.021, 0.0084], 0.38));
  color = tint(color, p.blush, front * 0.3 * blob(across, y, [0, 1.3465], [0.0052, 0.0036]));
  color = tint(color, p.shade, front * 0.2 * blob(across, y, [0.0094, 1.3725], [0.0042, 0.0125], 0.1));
  color = tint(color, p.shade, front * 0.2 * blob(across, y, [0.0068, 1.3455], [0.0016, 0.0024]));
  color = tint(color, p.shade, front * 0.34 * blob(across, y, [0.0031, 1.3437], [0.0016, 0.0009]));
  color = mix(color, [255, 250, 244], front * 0.42 * blob(across, y, [0, 1.3625], [0.0019, 0.0125]));
  color = mix(color, [255, 250, 244], front * 0.3 * blob(across, y, [0.0445, 1.3625], [0.0095, 0.0026], 0.4));
  color = paintBrowShade(color, across, y);
  color = paintEyes(color, across, y, travel);
  color = mix(color, p.beautyMark, front * smoothstep(0.001, 0.00051, Math.hypot(x + 0.043, y - 1.3585)));
  return paintLips(color, across, y);
}

export function scleraColor([x, y]: Point): Rgb {
  const p = FACE_PAINT;
  const across: number = Math.abs(x);
  const under: number = lidLine(across) - y;
  const shaded: Rgb = tint(p.sclera, p.scleraShade, 0.9 * smoothstep(0.0095, 0.0015, under));
  const corner: number = smoothstep(0.0255, 0.0205, across) + smoothstep(0.0475, 0.0535, across);
  return tint(shaded, p.scleraCorner, corner * 0.8);
}

export function irisColor(ex: number, ey: number): Rgb {
  const radius: number = Math.hypot(ex, ey);
  const angle: number = Math.atan2(ey, ex);
  const fine: number = noise(Math.cos(angle) * 21 + 90 + radius * 2.2, Math.sin(angle) * 21 + 90);
  const broad: number = noise(Math.cos(angle) * 8 + 30 + radius * 1.3, Math.sin(angle) * 8 + 30);
  const streak: number = noise(Math.cos(angle) * 55 + 30 + radius * 5, Math.sin(angle) * 55 + 60);
  const fibre: number = 0.52 + 0.39 * fine + 0.27 * broad + 0.33 * streak;
  const fall: number = smoothstep(-0.75, 0.8, ey);
  let color: Rgb = mix([121, 17, 40], [255, 112, 36], fall);
  color = mix(color, [255, 184, 87], 0.88 * smoothstep(-0.02, 0.72, ey) * smoothstep(0.98, 0.68, radius) * smoothstep(0.34, 0.6, radius));
  color = tint(color, [fibre, fibre, fibre], smoothstep(0.3, 0.42, radius));
  const ring: number = 0.44 + 0.065 * (fine - 0.5) + 0.035 * (broad - 0.5);
  color = mix(color, [255, 156, 58], 0.68 * Math.exp(-(((radius - ring) / 0.045) ** 2)) * (0.5 + 0.5 * fall));
  color = tint(color, [0.22, 0.18, 0.34], smoothstep(0.79, 0.97, radius));
  return mix(color, [14, 6, 16], 1 - smoothstep(0.325, 0.375, radius));
}
