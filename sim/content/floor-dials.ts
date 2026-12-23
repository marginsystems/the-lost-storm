import { byId, colour, each, fields, numeric, positive, share, text } from './read.ts';

export interface FloorDial {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly turnDegrees: number;
  readonly surface: string;
  readonly metal: string;
  readonly patina: string;
  readonly hour: number;
  readonly minute: number;
  readonly lost: number;
}

function readDial(value: unknown, where: string): FloorDial {
  const row = fields(value, where);
  return {
    id: text(row, 'id', where),
    x: numeric(row, 'x', where),
    z: numeric(row, 'z', where),
    radius: positive(row, 'radius', where),
    turnDegrees: numeric(row, 'turnDegrees', where),
    surface: text(row, 'surface', where),
    metal: colour(row, 'metal', where),
    patina: colour(row, 'patina', where),
    hour: numeric(row, 'hour', where),
    minute: numeric(row, 'minute', where),
    lost: share(row, 'lost', where),
  };
}

export function readFloorDials(value: unknown): ReadonlyMap<string, FloorDial> {
  return byId(each(value, 'floor dials', readDial), 'floor dials');
}
