import { byId, colour, ContentError, each, fields, numeric, positive, share, text } from './read.ts';

export const CAUSEWAY_LIMIT = { lanes: 3, shafts: 6, maxIntensity: 4, minSpan: 1, minWidth: 1, minClearance: 2.2, sag: 0.16 } as const;

interface Span {
  readonly x: number;
  readonly z: number;
  readonly endX: number;
  readonly endZ: number;
}

export interface PavingLane extends Span {
  readonly width: number;
  readonly bend: number;
}

export interface SunShaft {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly gain: number;
  readonly intensity?: number;
  readonly mist?: number;
}

export interface Drape extends Span {
  readonly height: number;
  readonly fall: number;
  readonly colour: string;
}

export interface Causeway {
  readonly id: string;
  readonly brass: string;
  readonly lanes: readonly PavingLane[];
  readonly shafts: readonly SunShaft[];
  readonly drapes: readonly Drape[];
}

function span(value: unknown, where: string): Span {
  const row = fields(value, where);
  const x: number = numeric(row, 'x', where);
  const z: number = numeric(row, 'z', where);
  const endX: number = numeric(row, 'endX', where);
  const endZ: number = numeric(row, 'endZ', where);
  if (Math.hypot(endX - x, endZ - z) < CAUSEWAY_LIMIT.minSpan) throw new ContentError(where, 'span is too short');
  return { x, z, endX, endZ };
}

function lane(value: unknown, where: string): PavingLane {
  const row = fields(value, where);
  const width: number = positive(row, 'width', where);
  if (width < CAUSEWAY_LIMIT.minWidth) throw new ContentError(where, 'no room between the inlays');
  return { ...span(value, where), width, bend: numeric(row, 'bend', where) };
}

function shaft(value: unknown, where: string): SunShaft {
  const row = fields(value, where);
  const intensity: number = row['intensity'] === undefined ? 1 : positive(row, 'intensity', where);
  if (intensity > CAUSEWAY_LIMIT.maxIntensity) throw new ContentError(where, `shaft intensity exceeds ${CAUSEWAY_LIMIT.maxIntensity}`);
  const mist: number = row['mist'] === undefined ? 1 : share(row, 'mist', where);
  return { x: numeric(row, 'x', where), z: numeric(row, 'z', where), radius: positive(row, 'radius', where), gain: share(row, 'gain', where), intensity, mist };
}

function drape(value: unknown, where: string): Drape {
  const row = fields(value, where);
  const height: number = positive(row, 'height', where);
  const fall: number = positive(row, 'fall', where);
  if (height - fall - CAUSEWAY_LIMIT.sag < CAUSEWAY_LIMIT.minClearance) throw new ContentError(where, 'cloth too low');
  return { ...span(value, where), height, fall, colour: colour(row, 'colour', where) };
}

function causeway(value: unknown, where: string): Causeway {
  const row = fields(value, where);
  const lanes: PavingLane[] = each(row['lanes'], `${where}.lanes`, lane);
  const shafts: SunShaft[] = each(row['shafts'], `${where}.shafts`, shaft);
  if (lanes.length > CAUSEWAY_LIMIT.lanes || shafts.length > CAUSEWAY_LIMIT.shafts) throw new ContentError(where, 'too many lanes or shafts');
  return { id: text(row, 'id', where), brass: colour(row, 'brass', where), lanes, shafts, drapes: each(row['drapes'], `${where}.drapes`, drape) };
}

export function readCauseways(value: unknown): ReadonlyMap<string, Causeway> {
  return byId(each(value, 'causeways', causeway), 'causeways');
}
