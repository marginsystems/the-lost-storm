import type { Fields } from '../../sim/content/read.ts';
import { fields, flag, numeric, positive, text } from '../../sim/content/read.ts';

export const LIGHT_BAKES_FILE: string = 'data/light-bakes.json';

export interface LightBakeEntry {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly texel: number;
  readonly fingerprint: string;
  readonly directions?: boolean;
  readonly probes?: string;
}

export interface LightBakes {
  readonly zones: Readonly<Record<string, LightBakeEntry>>;
}

function readEntry(value: unknown, where: string): LightBakeEntry {
  const source: Fields = fields(value, where);
  return {
    x: numeric(source, 'x', where),
    z: numeric(source, 'z', where),
    width: positive(source, 'width', where),
    depth: positive(source, 'depth', where),
    texel: positive(source, 'texel', where),
    fingerprint: text(source, 'fingerprint', where),
    ...(source['directions'] === undefined ? {} : { directions: flag(source, 'directions', where) }),
    ...(source['probes'] === undefined ? {} : { probes: text(source, 'probes', where) }),
  };
}

export function readLightBakes(value: unknown): LightBakes {
  const zones: Fields = fields(fields(value, 'light bakes')['zones'], 'light bakes zones');
  return { zones: Object.fromEntries(Object.entries(zones).map(([zone, entry]: [string, unknown]): [string, LightBakeEntry] => [zone, readEntry(entry, `light bake ${zone}`)])) };
}
