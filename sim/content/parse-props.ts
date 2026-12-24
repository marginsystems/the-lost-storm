import { propCache, propLid, propSeat } from './parse-cache.ts';
import { propClimb } from './parse-climb.ts';
import { propLight } from './parse-light.ts';
import { service } from './parse-trade.ts';
import type { PropClimb, PropDef } from './prop-types.ts';
import { RISE_SIDES } from './prop-types.ts';
import type { Fields } from './read.ts';
import { ContentError, choice, colour, fields, flag, nullableText, numeric, positive, text } from './read.ts';

export function dressing(value: unknown, where: string): Record<string, string> {
  if (value === undefined) return {};
  const source: Fields = fields(value, where);
  const mapped: Record<string, string> = {};
  for (const key of Object.keys(source)) mapped[key] = text(source, key, where);
  return mapped;
}

export function prop(value: unknown, where: string): PropDef {
  const source: Fields = fields(value, where);
  const blockRadius: number = numeric(source, 'blockRadius', where);
  const blockLength: number = source['blockLength'] === undefined ? 0 : numeric(source, 'blockLength', where);
  if (blockRadius < 0 || blockLength < 0) throw new ContentError(`${where}.blockRadius`, 'a collider cannot be negative');
  if (blockLength > 0 && blockRadius === 0) throw new ContentError(`${where}.blockRadius`, 'a collider with a length needs a radius above zero to block anything');
  const model: string = text(source, 'model', where);
  const walkOn: boolean = source['walkOn'] === undefined ? false : flag(source, 'walkOn', where);
  const solid: boolean | null = source['solid'] === undefined ? null : flag(source, 'solid', where);
  if (walkOn && solid !== null) throw new ContentError(`${where}.walkOn`, 'a prop the hero walks on never blocks, so it cannot also say whether it is solid');
  const climb: PropClimb | null = propClimb(source['climb'], `${where}.climb`);
  if (climb !== null && (walkOn || solid !== null)) throw new ContentError(`${where}.climb`, 'a prop the hero climbs is blocked only by its own walls, so it cannot also be walkOn or say whether it is solid');
  const def: PropDef = {
    id: text(source, 'id', where),
    model,
    footprint: source['footprint'] === undefined ? model : text(source, 'footprint', where),
    scale: numeric(source, 'scale', where),
    blockRadius,
    blockLength,
    solid,
    walkOn,
    climb,
    rises: source['rises'] === undefined ? null : choice(source, 'rises', RISE_SIDES, where),
    shadow: source['shadow'] === undefined ? true : flag(source, 'shadow', where),
    occluder: source['occluder'] === undefined ? false : flag(source, 'occluder', where),
    ...(source['float'] === undefined ? {} : { float: flag(source, 'float', where) }),
    ...(source['groundPatch'] === undefined ? {} : { groundPatch: flag(source, 'groundPatch', where) }),
    ...(source['sway'] === undefined ? {} : { sway: positive(source, 'sway', where) }),
    footprints: [],
    height: 0,
    light: propLight(source['light'], `${where}.light`),
    surfaces: dressing(source['surfaces'], `${where}.surfaces`),
    tint: source['tint'] === undefined ? null : colour(source, 'tint', where),
    ...(source['gain'] === undefined ? {} : { gain: positive(source, 'gain', where) }),
    ...(source['sink'] === undefined ? {} : { sink: positive(source, 'sink', where) }),
    service: service(source, where),
    label: nullableText(source, 'label', where),
    cache: propCache(source['cache'], `${where}.cache`),
    lid: propLid(source['lid'], `${where}.lid`),
    seat: propSeat(source['seat'], `${where}.seat`),
  };
  if (def.float === true && (def.solid !== false || def.blockRadius > 0 || def.shadow || def.rises !== null || def.light !== null || def.service !== null || def.cache !== null || def.lid !== null || def.seat !== null)) {
    throw new ContentError(`${where}.float`, 'a floating prop must be non-solid scenery without a shadow, rise, light, service, cache, lid or seat');
  }
  if (def.groundPatch === true && (def.solid !== false || def.blockRadius > 0 || def.shadow || def.occluder || def.float === true || def.tint !== null || def.rises !== null || def.light !== null || def.service !== null || def.cache !== null || def.lid !== null || def.seat !== null)) {
    throw new ContentError(`${where}.groundPatch`, 'a ground patch lies flat on the floor, so it must be non-solid scenery without a shadow, occluder, float, tint, rise, light, service, cache, lid or seat');
  }
  return def;
}
