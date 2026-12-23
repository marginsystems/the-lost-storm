import { byId, colour, each, fields, nonNegative, positive, text } from './read.ts';

export interface CaveWallLook {
  readonly id: string;
  readonly surface: string;
  readonly tall: number;
  readonly low: number;
  readonly ragged: number;
  readonly shade: string;
  readonly gain: number;
}

function readCaveWall(value: unknown, where: string): CaveWallLook {
  const row = fields(value, where);
  return {
    id: text(row, 'id', where),
    surface: text(row, 'surface', where),
    tall: positive(row, 'tall', where),
    low: positive(row, 'low', where),
    ragged: nonNegative(row, 'ragged', where),
    shade: colour(row, 'shade', where),
    gain: positive(row, 'gain', where),
  };
}

export function readCaveWalls(value: unknown): ReadonlyMap<string, CaveWallLook> {
  return byId(each(value, 'cave walls', readCaveWall), 'cave walls');
}
