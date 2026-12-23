import { byId, colour, each, fields, nonNegative, text } from './read.ts';

export interface CaveAirLook {
  readonly id: string;
  readonly drips: number;
  readonly motes: number;
  readonly water: string;
  readonly dust: string;
}

function readAir(value: unknown, where: string): CaveAirLook {
  const row = fields(value, where);
  return {
    id: text(row, 'id', where),
    drips: nonNegative(row, 'drips', where),
    motes: nonNegative(row, 'motes', where),
    water: colour(row, 'water', where),
    dust: colour(row, 'dust', where),
  };
}

export function readCaveAir(value: unknown): ReadonlyMap<string, CaveAirLook> {
  return byId(each(value, 'cave air', readAir), 'cave air');
}
