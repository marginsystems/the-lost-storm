import type { Fields } from './read.ts';
import { ContentError, fields, nonNegative, positive } from './read.ts';

export const REEL_LIMITS = { degrees: 30, sag: 0.4 } as const;

export interface RigReel {
  readonly tip: number;
  readonly sag: number;
  readonly long: number;
  readonly wide: number;
}

export function rigReel(value: unknown, where: string): RigReel {
  const source: Fields = fields(value, where);
  const degrees: number = positive(source, 'tipDegrees', where);
  if (degrees > REEL_LIMITS.degrees) throw new ContentError(`${where}.tipDegrees`, `expected at most ${REEL_LIMITS.degrees}`);
  const sag: number = nonNegative(source, 'sag', where);
  if (sag > REEL_LIMITS.sag) throw new ContentError(`${where}.sag`, `expected at most ${REEL_LIMITS.sag}`);
  return { tip: (degrees * Math.PI) / 180, sag, long: nonNegative(source, 'long', where), wide: nonNegative(source, 'wide', where) };
}
