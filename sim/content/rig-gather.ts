import type { Fields } from './read.ts';
import { ContentError, fields, nonNegative } from './read.ts';

export const GATHER_LIMITS = { crouch: 0.4, back: 0.3, degrees: 30 } as const;

export interface RigGather {
  readonly crouch: number;
  readonly back: number;
  readonly dip: number;
  readonly lean: number;
  readonly arch: number;
  readonly coil: number;
}

function upTo(source: Fields, key: string, most: number, where: string): number {
  if (source[key] === undefined) return 0;
  const value: number = nonNegative(source, key, where);
  if (value > most) throw new ContentError(`${where}.${key}`, `expected at most ${most}`);
  return value;
}

export function rigGather(value: unknown, where: string): RigGather {
  const source: Fields = fields(value, where);
  const turn = (key: string): number => (upTo(source, key, GATHER_LIMITS.degrees, where) * Math.PI) / 180;
  return {
    crouch: upTo(source, 'crouch', GATHER_LIMITS.crouch, where),
    back: upTo(source, 'back', GATHER_LIMITS.back, where),
    dip: turn('dipDegrees'),
    lean: turn('leanDegrees'),
    arch: turn('archDegrees'),
    coil: turn('coilDegrees'),
  };
}
