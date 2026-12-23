import { byId, choice, colour, each, fields, numeric, positive, share, text } from './read.ts';

const FINISHES = ['moss', 'rime', 'ash', 'gilt', 'salt'] as const;
export type Finish = (typeof FINISHES)[number];

export interface Landscape {
  readonly id: string;
  readonly finish: Finish;
  readonly deposit: string;
  readonly shaft: string;
  readonly angle: number;
  readonly span: number;
  readonly cover: number;
  readonly gather: number;
}

function readLandscape(value: unknown, where: string): Landscape {
  const row = fields(value, where);
  return {
    id: text(row, 'id', where),
    finish: choice(row, 'finish', FINISHES, where),
    deposit: colour(row, 'deposit', where),
    shaft: colour(row, 'shaft', where),
    angle: numeric(row, 'angle', where),
    span: positive(row, 'span', where),
    cover: row['cover'] === undefined ? 1 : share(row, 'cover', where),
    gather: row['gather'] === undefined ? 0 : share(row, 'gather', where),
  };
}

export function readLandscapes(value: unknown): ReadonlyMap<string, Landscape> {
  return byId(each(value, 'landscapes', readLandscape), 'landscapes');
}
