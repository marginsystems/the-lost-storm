import { straightRows } from './pixel-readback.ts';

export const PICTURE_LIFT = {
  floor: 0.25,
  strongest: 0.7,
  solid: 128,
  darkest: 1 / 255,
  red: 0.2126,
  green: 0.7152,
  blue: 0.0722,
  white: 255,
  channels: 4,
} as const;

function lightAt(rgba: Uint8ClampedArray, at: number): number {
  return ((rgba[at] ?? 0) * PICTURE_LIFT.red + (rgba[at + 1] ?? 0) * PICTURE_LIFT.green + (rgba[at + 2] ?? 0) * PICTURE_LIFT.blue) / PICTURE_LIFT.white;
}

export function meanLight(rgba: Uint8ClampedArray): number {
  let total: number = 0;
  let solid: number = 0;
  for (let at: number = 0; at < rgba.length; at += PICTURE_LIFT.channels) {
    if ((rgba[at + 3] ?? 0) < PICTURE_LIFT.solid) continue;
    total += lightAt(rgba, at);
    solid += 1;
  }
  return solid === 0 ? 1 : total / solid;
}

export function liftDark(rgba: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const mean: number = Math.max(meanLight(rgba), PICTURE_LIFT.darkest);
  if (mean >= PICTURE_LIFT.floor) return rgba;
  const power: number = Math.max(PICTURE_LIFT.strongest, Math.log(PICTURE_LIFT.floor) / Math.log(mean));
  for (let at: number = 0; at < rgba.length; at += PICTURE_LIFT.channels) {
    const scale: number = Math.max(lightAt(rgba, at), PICTURE_LIFT.darkest) ** (power - 1);
    rgba[at] = (rgba[at] ?? 0) * scale;
    rgba[at + 1] = (rgba[at + 1] ?? 0) * scale;
    rgba[at + 2] = (rgba[at + 2] ?? 0) * scale;
  }
  return rgba;
}

export function pictureRows(pixels: Uint8Array, width: number, height: number, first: 'bottom' | 'top' = 'bottom'): Uint8ClampedArray<ArrayBuffer> {
  return liftDark(straightRows(pixels, width, height, first));
}
