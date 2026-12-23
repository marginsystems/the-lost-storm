import type { Fields } from './read.ts';
import type { ZoneGrade, ZoneHaze } from './ambience-types.ts';
import { ContentError, colour, fields, nonNegative, positive, share } from './read.ts';

export const DEFAULT_GRADE: ZoneGrade = {
  exposure: 1,
  contrast: 1.28,
  saturation: 0.66,
  warmSaturation: 1.18,
  shadowTint: '#b4cdf2',
  shadowAmount: 0.62,
  highlightTint: '#ffdcb0',
  highlightAmount: 0.22,
  balance: 0.32,
};

export const DEFAULT_HAZE: Omit<ZoneHaze, 'color'> = {
  density: 0.5,
  height: 0.3,
  depth: 2.2,
  glow: 1.3,
  drift: 0.55,
  scale: 9,
  clear: 4,
  lit: 0,
};

function orDefault(source: Fields, key: string, fallback: number, read: (source: Fields, key: string, where: string) => number, where: string): number {
  return source[key] === undefined ? fallback : read(source, key, where);
}

function lightening(source: Fields, key: string, where: string): number {
  const value: number = nonNegative(source, key, where);
  if (value < 1) throw new ContentError(`${where}.${key}`, 'expected a number of one or more, so the haze never darkens a lit pixel');
  return value;
}

function colourOr(source: Fields, key: string, fallback: string, where: string): string {
  return source[key] === undefined ? fallback : colour(source, key, where);
}

export function zoneGrade(value: unknown, where: string): ZoneGrade {
  if (value === undefined) return DEFAULT_GRADE;
  const source: Fields = fields(value, where);
  const base: ZoneGrade = DEFAULT_GRADE;
  return {
    exposure: orDefault(source, 'exposure', base.exposure, positive, where),
    contrast: orDefault(source, 'contrast', base.contrast, positive, where),
    saturation: orDefault(source, 'saturation', base.saturation, nonNegative, where),
    warmSaturation: orDefault(source, 'warmSaturation', base.warmSaturation, nonNegative, where),
    shadowTint: colourOr(source, 'shadowTint', base.shadowTint, where),
    shadowAmount: orDefault(source, 'shadowAmount', base.shadowAmount, share, where),
    highlightTint: colourOr(source, 'highlightTint', base.highlightTint, where),
    highlightAmount: orDefault(source, 'highlightAmount', base.highlightAmount, share, where),
    balance: orDefault(source, 'balance', base.balance, share, where),
  };
}

export function zoneHaze(value: unknown, sky: string, where: string): ZoneHaze {
  if (value === undefined) return { color: sky, ...DEFAULT_HAZE };
  const source: Fields = fields(value, where);
  const base: Omit<ZoneHaze, 'color'> = DEFAULT_HAZE;
  return {
    color: colourOr(source, 'color', sky, where),
    density: orDefault(source, 'density', base.density, share, where),
    height: orDefault(source, 'height', base.height, nonNegative, where),
    depth: orDefault(source, 'depth', base.depth, positive, where),
    glow: orDefault(source, 'glow', base.glow, lightening, where),
    drift: orDefault(source, 'drift', base.drift, share, where),
    scale: orDefault(source, 'scale', base.scale, positive, where),
    clear: orDefault(source, 'clear', base.clear, nonNegative, where),
    lit: orDefault(source, 'lit', base.lit, nonNegative, where),
  };
}
