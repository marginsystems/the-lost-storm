import raw from '../../data/boundary-kits.json' with { type: 'json' };
import { byId, ContentError, each, fields, flag, text, textList, type Fields } from './read.ts';

export interface BoundaryKit {
  readonly pier: string;
  readonly courses: readonly [string, ...string[]];
  readonly surfaces: Readonly<Record<string, string>>;
}

export interface ZoneBoundary {
  readonly id: string;
  readonly weatheredBank: boolean;
  readonly kit: BoundaryKit;
}

export function readDressing(source: Fields, where: string): Readonly<Record<string, string>> {
  const surfaces: Fields = fields(source['surfaces'], `${where}.surfaces`);
  return Object.fromEntries(Object.keys(surfaces).map((material: string): [string, string] => [material, text(surfaces, material, `${where}.surfaces`)]));
}

function readBoundary(value: unknown, where: string): ZoneBoundary {
  const row: Fields = fields(value, where);
  const [first, ...rest] = textList(row, 'courses', where);
  if (first === undefined) throw new ContentError(`${where}.courses`, 'expected at least one course');
  return {
    id: text(row, 'id', where),
    weatheredBank: flag(row, 'weatheredBank', where),
    kit: { pier: text(row, 'pier', where), courses: [first, ...rest], surfaces: readDressing(row, where) },
  };
}

export function readBoundaryKits(value: unknown): ReadonlyMap<string, ZoneBoundary> {
  return byId(each(value, 'boundary kits', readBoundary), 'boundary kits');
}

export const BOUNDARY_KITS: ReadonlyMap<string, ZoneBoundary> = readBoundaryKits(raw);
