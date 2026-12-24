import type { Fields } from './read.ts';
import { ContentError, fields, items, positive, text, triple } from './read.ts';

export interface LooseBone {
  readonly joint: string;
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  readonly thick: number;
}

function looseBone(value: unknown, where: string): LooseBone {
  const source: Fields = fields(value, where);
  const from: LooseBone['from'] = triple(source, 'from', where);
  const to: LooseBone['to'] = triple(source, 'to', where);
  if (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) === 0) throw new ContentError(where, 'expected a bone with a length');
  return { joint: text(source, 'joint', where), from, to, thick: positive(source, 'thick', where) };
}

export function looseBones(value: unknown, where: string): readonly LooseBone[] {
  const bones: readonly LooseBone[] = items(value, where).map((entry: unknown, index: number): LooseBone => looseBone(entry, `${where}[${index}]`));
  if (new Set<string>(bones.map(({ joint }: LooseBone): string => joint)).size !== bones.length) throw new ContentError(where, 'expected every joint once');
  return bones;
}
