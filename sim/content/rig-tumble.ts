import type { Fields } from './read.ts';
import { ContentError, fields, fraction, nonNegative, numeric, positive } from './read.ts';

export interface RigTumble {
  readonly land: number;
  readonly hop: number;
  readonly reach: number;
  readonly spin: number;
  readonly fallsToward: number | null;
}

export function rigTumble(value: unknown, where: string): RigTumble {
  const source: Fields = fields(value, where);
  const spin: number = nonNegative(source, 'spin', where);
  if (spin > Math.PI) throw new ContentError(`${where}.spin`, 'expected at most half a turn');
  return {
    land: fraction(source, 'land', where),
    hop: positive(source, 'hop', where),
    reach: positive(source, 'reach', where),
    spin,
    fallsToward: source['fallsTowardDegrees'] === undefined ? null : (numeric(source, 'fallsTowardDegrees', where) * Math.PI) / 180,
  };
}
