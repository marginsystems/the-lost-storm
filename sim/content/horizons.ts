import raw from '../../data/horizons.json' with { type: 'json' };
import { readDressing } from './boundary-kits.ts';
import { each, fields, flag, numeric, positive, text, type Fields } from './read.ts';

export interface Horizon {
  readonly model: string;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly foreground: boolean;
}

function readHorizon(value: unknown, where: string): Horizon {
  const row: Fields = fields(value, where);
  return {
    model: text(row, 'model', where),
    surfaces: readDressing(row, where),
    x: numeric(row, 'x', where),
    y: numeric(row, 'y', where),
    z: numeric(row, 'z', where),
    yaw: numeric(row, 'yawDegrees', where) * Math.PI / 180,
    scale: positive(row, 'scale', where),
    foreground: flag(row, 'foreground', where),
  };
}

export function readHorizons(value: unknown): ReadonlyMap<string, readonly Horizon[]> {
  const zones: Fields = fields(value, 'horizons');
  return new Map<string, readonly Horizon[]>(Object.keys(zones).map((id: string): [string, readonly Horizon[]] => [id, each(zones[id], `horizons.${id}`, readHorizon)]));
}

export const HORIZONS: ReadonlyMap<string, readonly Horizon[]> = readHorizons(raw);
