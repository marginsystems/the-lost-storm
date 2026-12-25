import { lidLine, lipShare, noise, smoothstep, type Rgb } from './mage-face-paint.ts';
import { eyePoint } from './mage-face-profile.ts';
import { unit, type FacePiece, type Point } from './mage-face-shape.ts';

const FINISH = {
  satin: 0.77,
  lips: 0.43,
  lashes: 0.87,
  whites: 0.49,
  lid: 0.57,
  cornea: 0.39,
  limbus: 0.53,
  hairRoot: 0.83,
  hairLight: 0.55,
  glossRidge: 0.29,
} as const;

function normal(x: number, y: number): Rgb {
  const [nx, ny, nz]: Point = unit([x, y, 1]);
  return [(nx + 1) * 127.5, (ny + 1) * 127.5, (nz + 1) * 127.5];
}

export function portraitSurface([x, y]: Point, piece: FacePiece): Rgb {
  if (piece === 'sclera') return [128, FINISH.whites * 255, 0];
  if (piece !== 'skin') return [128, FINISH.lashes * 255, 0];
  const across: number = Math.abs(x);
  const [upper, lower] = lipShare(across, y);
  const lip: number = lower + 0.8 * upper;
  const brow: number = Math.exp(-(((across - 0.034) / 0.015) ** 2) - ((y - lidLine(across) - 0.0014) / 0.0029) ** 2);
  const cheek: number = Math.exp(-(((across - 0.042) / 0.014) ** 2) - ((y - 1.36) / 0.007) ** 2);
  const pore: number = noise(x * 1390, y * 1390) - 0.5;
  const crease: number = noise(x * 2400, y * 250) - 0.5;
  const gloss: number = FINISH.satin + (FINISH.lips - FINISH.satin) * lip + (FINISH.lid - FINISH.satin) * brow - 0.12 * cheek;
  const height: number = 128 + pore * 13 + lip * (29 + crease * 28);
  return [height, (gloss + pore * 0.086 + lip * crease * 0.12) * 255, 0];
}

export function skinNormal(horizontal: number, vertical: number): Rgb {
  return normal(horizontal * FINISH.glossRidge / 127.5, vertical * FINISH.glossRidge / 127.5);
}

export function cornea(u: number, v: number): Rgb {
  const [x, y] = eyePoint(u, v);
  return normal(x * 0.072, -y * 0.072);
}

export function eyeRoughness(u: number, v: number): number {
  const radius: number = Math.hypot(...eyePoint(u, v));
  return FINISH.cornea + (FINISH.limbus - FINISH.cornea) * smoothstep(0.2, 0.98, radius);
}

export function hairRoughness(light: number): number {
  return FINISH.hairRoot + (FINISH.hairLight - FINISH.hairRoot) * smoothstep(55, 179, light);
}
