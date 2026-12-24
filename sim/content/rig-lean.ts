import type { Fields } from './read.ts';
import { ContentError, fields, nonNegative } from './read.ts';

export const LEAN_LIMITS = { degrees: 30, drift: 0.12 } as const;

export interface RigLean {
  readonly pitch: number;
  readonly bank: number;
  readonly drift: number;
}

function upTo(source: Fields, key: string, most: number, where: string): number {
  if (source[key] === undefined) return 0;
  const value: number = nonNegative(source, key, where);
  if (value > most) throw new ContentError(`${where}.${key}`, `expected at most ${most}`);
  return value;
}

export function rigLean(value: unknown, where: string): RigLean {
  const source: Fields = fields(value, where);
  const turn = (key: string): number => (upTo(source, key, LEAN_LIMITS.degrees, where) * Math.PI) / 180;
  return { pitch: turn('pitchDegrees'), bank: turn('bankDegrees'), drift: upTo(source, 'drift', LEAN_LIMITS.drift, where) };
}
