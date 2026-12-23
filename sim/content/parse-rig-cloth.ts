import { chainSwing, collider } from './parse-rig-dynamics.ts';
import type { Fields } from './read.ts';
import { ContentError, each, fields, positive, text, triple } from './read.ts';
import type { RigCloth, RigClothColumn, RigClothPanel, Triple } from './rig-types.ts';

function column(value: unknown, where: string): RigClothColumn {
  const [x, z, more] = Array.isArray(value) ? value.map((entry: unknown): unknown => entry) : [];
  if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(x) || !Number.isFinite(z) || more !== undefined) throw new ContentError(where, 'expected an x and a z');
  return [x, z];
}

function columns(value: unknown, where: string): readonly RigClothColumn[] {
  const across: readonly RigClothColumn[] = each(value, where, column);
  if (across.length === 0) throw new ContentError(where, 'expected at least one column');
  return across;
}

function panel(value: unknown, where: string): RigClothPanel {
  const source: Fields = fields(value, where);
  const from: Triple = triple(source, 'from', where);
  const to: Triple = triple(source, 'to', where);
  if (from.some((low: number, axis: number): boolean => low >= (to[axis] ?? low))) throw new ContentError(`${where}.to`, 'expected a corner above from on every axis');
  const rows: number = positive(source, 'rows', where);
  if (!Number.isInteger(rows)) throw new ContentError(`${where}.rows`, 'expected a whole number');
  return {
    bone: text(source, 'bone', where),
    from,
    to,
    rows,
    ...(source['columns'] === undefined ? {} : { columns: columns(source['columns'], `${where}.columns`) }),
    ...(source['garment'] === undefined ? {} : { garment: triple(source, 'garment', where) }),
  };
}

export function rigCloth(value: unknown, where: string): RigCloth {
  const source: Fields = fields(value, where);
  return {
    panels: each(source['panels'], `${where}.panels`, panel),
    hang: chainSwing(fields(source['hang'], `${where}.hang`), `${where}.hang`),
    colliders: each(source['colliders'], `${where}.colliders`, collider),
  };
}
