import { isFields } from '../content/read.ts';
import type { ZoneDef } from '../content/zone-types.ts';
import type { Vec2 } from '../math.ts';
import { zoneGrid } from '../nav/marker-bodies.ts';
import { findHero } from '../world/heroes.ts';
import type { PlayerState, World } from '../world/types.ts';
import type { ContentIndex } from './codec.ts';
import { CODEC, byteRuns, contentIndex, decodeValue, encodeValue, isPlainRecord } from './codec.ts';
import type { ListSpec } from './lists.ts';
import { AREAS, GROUND, HAZARDS, MINIONS, MOMENTS, MONSTERS, NPCS, OTHER_HEROES, PROJECTILES, WARDS } from './lists.ts';

export const COPY_VIEW = {
  radius: 40,
} as const;

export interface EntityChange {
  readonly id: number;
  readonly fields: Readonly<Record<string, unknown>>;
}

export interface ListFrame {
  readonly order: readonly number[] | null;
  readonly changed: readonly EntityChange[];
}

export interface CellFrame {
  readonly full: boolean;
  readonly runs: readonly number[];
}

export interface CopyFrame {
  readonly hero: number;
  readonly section: Readonly<Record<string, unknown>>;
  readonly self: Readonly<Record<string, unknown>>;
  readonly lists: Readonly<Record<string, ListFrame>>;
  readonly cells: CellFrame | null;
}

export interface FieldSent {
  readonly text: string;
  readonly keys: ReadonlyMap<string, string> | null;
}

export interface CopySent {
  readonly entities: Map<string, Map<number, Map<string, FieldSent>>>;
  readonly orders: Map<string, string>;
  readonly section: Map<string, FieldSent>;
  readonly self: Map<string, FieldSent>;
  walkable: Uint8Array | null;
  zone: ZoneDef | null;
}

export function freshSent(): CopySent {
  return { entities: new Map<string, Map<number, Map<string, FieldSent>>>(), orders: new Map<string, string>(), section: new Map<string, FieldSent>(), self: new Map<string, FieldSent>(), walkable: null, zone: null };
}

function sectionOf(world: World): Readonly<Record<string, unknown>> {
  return {
    time: world.time,
    zone: world.zone,
    party: world.party,
    surge: world.surge,
    surgeTimer: world.surgeTimer,
    echoes: world.echoes,
    dialogue: world.dialogue,
    service: world.service,
    wake: world.wake,
    shift: world.shift,
    shore: world.shore,
    shoreBlocks: world.shoreBlocks,
    flash: world.flash,
    glitch: world.glitch,
    scene: world.scene,
    portal: world.portal,
    cachesOpened: world.cachesOpened,
    strikeMisses: world.strikeMisses,
  };
}

function keyTexts(encoded: unknown): Map<string, string> | null {
  if (!isPlainRecord(encoded)) return null;
  return new Map<string, string>(Object.entries(encoded).map(([key, value]: [string, unknown]): [string, string] => [key, JSON.stringify(value)]));
}

function patchOf(encoded: Readonly<Record<string, unknown>>, now: ReadonlyMap<string, string>, was: ReadonlyMap<string, string>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [key, text] of now) if (was.get(key) !== text) patch[key] = encoded[key];
  for (const key of was.keys()) if (!now.has(key)) patch[key] = { [CODEC.missing]: 1 };
  return { [CODEC.patch]: patch };
}

function changesOf(index: ContentIndex, values: Readonly<Record<string, unknown>>, keys: readonly string[], sent: Map<string, FieldSent>): Record<string, unknown> {
  const changed: Record<string, unknown> = {};
  for (const key of keys) {
    const encoded: unknown = encodeValue(index, values[key]);
    const text: string = JSON.stringify(encoded);
    const was: FieldSent | undefined = sent.get(key);
    if (was?.text === text) continue;
    const now: Map<string, string> | null = keyTexts(encoded);
    sent.set(key, { text, keys: now });
    changed[key] = now !== null && was !== undefined && was.keys !== null && isPlainRecord(encoded) ? patchOf(encoded, now, was.keys) : encoded;
  }
  for (const key of sent.keys()) {
    if (keys.includes(key)) continue;
    sent.delete(key);
    changed[key] = encodeValue(index, undefined);
  }
  return changed;
}

function near(at: Vec2, hero: PlayerState): boolean {
  return Math.hypot(at.x - hero.pos.x, at.z - hero.pos.z) <= COPY_VIEW.radius;
}

function listFrame<T extends { readonly id: number }>(world: World, spec: ListSpec<T>, hero: PlayerState, sent: CopySent, index: ContentIndex, shown: (entity: T) => boolean): ListFrame {
  const known: Map<number, Map<string, FieldSent>> = sent.entities.get(spec.name) ?? new Map<number, Map<string, FieldSent>>();
  sent.entities.set(spec.name, known);
  const visible: T[] = spec.of(world).filter((entity: T): boolean => shown(entity) && (spec.always || near(spec.at(entity), hero)));
  const order: number[] = visible.map((entity: T): number => entity.id);
  const orderText: string = JSON.stringify(order);
  const orderChanged: boolean = sent.orders.get(spec.name) !== orderText;
  sent.orders.set(spec.name, orderText);
  for (const id of known.keys()) if (!order.includes(id)) known.delete(id);
  const changed: EntityChange[] = [];
  for (const entity of visible) {
    const record: Map<string, FieldSent> = known.get(entity.id) ?? new Map<string, FieldSent>();
    known.set(entity.id, record);
    const values: Readonly<Record<string, unknown>> = spec.project?.(entity) ?? { ...entity };
    const keys: readonly string[] = spec.fields ?? Object.keys(values);
    const fields: Record<string, unknown> = changesOf(index, values, keys, record);
    if (Object.keys(fields).length > 0) changed.push({ id: entity.id, fields });
  }
  return { order: orderChanged ? order : null, changed };
}

function cellFrame(world: World, sent: CopySent): CellFrame | null {
  const walkable: Uint8Array = world.grid.walkable;
  const last: Uint8Array | null = sent.zone === world.zone ? sent.walkable : null;
  sent.zone = world.zone;
  if (last === null || last.length !== walkable.length) {
    sent.walkable = walkable.slice();
    return { full: true, runs: byteRuns(walkable) };
  }
  const changes: number[] = [];
  for (let at: number = 0; at < walkable.length; at += 1) {
    const value: number = walkable[at] ?? 0;
    if (last[at] !== value) changes.push(at, value);
  }
  if (changes.length === 0) return null;
  sent.walkable = walkable.slice();
  return { full: false, runs: changes };
}

export function frameFor(world: World, heroId: number, sent: CopySent): CopyFrame {
  const hero: PlayerState | null = findHero(world, heroId);
  if (hero === null) throw new Error(`no hero ${heroId} in this copy`);
  const index: ContentIndex = contentIndex(world.content);
  const section: Readonly<Record<string, unknown>> = sectionOf(world);
  const own: Readonly<Record<string, unknown>> = { ...hero };
  const mine = (owner: number | undefined): boolean => owner === undefined || owner === heroId;
  return {
    hero: heroId,
    section: changesOf(index, section, Object.keys(section), sent.section),
    self: changesOf(index, own, Object.keys(own), sent.self),
    lists: {
      monsters: listFrame(world, MONSTERS, hero, sent, index, (): boolean => true),
      npcs: listFrame(world, NPCS, hero, sent, index, (): boolean => true),
      projectiles: listFrame(world, PROJECTILES, hero, sent, index, (): boolean => true),
      minions: listFrame(world, MINIONS, hero, sent, index, (): boolean => true),
      hazards: listFrame(world, HAZARDS, hero, sent, index, (): boolean => true),
      areas: listFrame(world, AREAS, hero, sent, index, (): boolean => true),
      wards: listFrame(world, WARDS, hero, sent, index, (): boolean => true),
      moments: listFrame(world, MOMENTS, hero, sent, index, (): boolean => true),
      ground: listFrame(world, GROUND, hero, sent, index, (item: { readonly owner?: number }): boolean => mine(item.owner)),
      heroes: listFrame(world, OTHER_HEROES, hero, sent, index, (other: PlayerState): boolean => other.id !== heroId),
    },
    cells: cellFrame(world, sent),
  };
}

function readNumbers(value: unknown, where: string): number[] {
  if (!Array.isArray(value)) throw new Error(`${where} is not a list`);
  return value.map((entry: unknown): number => {
    if (typeof entry !== 'number') throw new Error(`${where} holds something other than a number`);
    return entry;
  });
}

function readRecord(value: unknown, where: string): Readonly<Record<string, unknown>> {
  if (!isFields(value)) throw new Error(`${where} is not a record`);
  return value;
}

function readList(value: unknown, where: string): ListFrame {
  const list: Readonly<Record<string, unknown>> = readRecord(value, where);
  const changed: unknown = list.changed;
  if (!Array.isArray(changed)) throw new Error(`${where} has no changes`);
  return {
    order: list.order === null ? null : readNumbers(list.order, `${where} order`),
    changed: changed.map((entry: unknown): EntityChange => {
      const change: Readonly<Record<string, unknown>> = readRecord(entry, `${where} change`);
      if (typeof change.id !== 'number') throw new Error(`${where} change has no id`);
      return { id: change.id, fields: readRecord(change.fields, `${where} change fields`) };
    }),
  };
}

export function readCopyFrame(value: unknown): CopyFrame {
  const frame: Readonly<Record<string, unknown>> = readRecord(value, 'copy frame');
  if (typeof frame.hero !== 'number') throw new Error('copy frame has no hero');
  const lists: Readonly<Record<string, unknown>> = readRecord(frame.lists, 'copy frame lists');
  const read: Record<string, ListFrame> = {};
  for (const [name, list] of Object.entries(lists)) read[name] = readList(list, `copy frame ${name}`);
  const cells: Readonly<Record<string, unknown>> | null = frame.cells === null ? null : readRecord(frame.cells, 'copy frame cells');
  return {
    hero: frame.hero,
    section: readRecord(frame.section, 'copy frame section'),
    self: readRecord(frame.self, 'copy frame self'),
    lists: read,
    cells: cells === null ? null : { full: cells.full === true, runs: readNumbers(cells.runs, 'copy frame cells') },
  };
}

function place(target: object, key: string, value: unknown): void {
  if (value === undefined) Reflect.deleteProperty(target, key);
  else Reflect.set(target, key, value);
}

function settle(world: World, target: object, fields: Readonly<Record<string, unknown>>): void {
  for (const [key, raw] of Object.entries(fields)) {
    const patch: unknown = isFields(raw) ? raw[CODEC.patch] : undefined;
    if (!isFields(patch)) {
      place(target, key, decodeValue(world.content, raw));
      continue;
    }
    const current: unknown = Reflect.get(target, key);
    const merged: Record<string, unknown> = isFields(current) ? { ...current } : {};
    settle(world, merged, patch);
    place(target, key, merged);
  }
}

function applySection(world: World, section: Readonly<Record<string, unknown>>): void {
  const was: ZoneDef = world.zone;
  settle(world, world, section);
  if (world.zone !== was) world.grid = zoneGrid(world.content, world.zone);
}

function applyCells(world: World, cells: CellFrame | null): void {
  if (cells === null) return;
  const walkable: Uint8Array = world.grid.walkable;
  if (!cells.full) {
    for (let at: number = 0; at + 1 < cells.runs.length; at += 2) walkable[cells.runs[at] ?? 0] = cells.runs[at + 1] ?? 0;
    return;
  }
  let cell: number = 0;
  for (let at: number = 0; at + 1 < cells.runs.length; at += 2) {
    const length: number = cells.runs[at + 1] ?? 0;
    walkable.fill(cells.runs[at] ?? 0, cell, cell + length);
    cell += length;
  }
}

function applyList<T extends { readonly id: number }>(world: World, spec: ListSpec<T>, frame: ListFrame | undefined, keep: readonly T[]): void {
  if (frame === undefined) return;
  const byId: Map<number, T> = new Map<number, T>(spec.of(world).map((entity: T): [number, T] => [entity.id, entity]));
  for (const change of frame.changed) {
    const base: T | null = byId.get(change.id) ?? spec.make(world);
    if (base !== null) {
      const fields: Readonly<Record<string, unknown>> = change.fields;
      const stats: unknown = fields.stats;
      if (spec.name === 'heroes' && isFields(stats) && !isFields(stats[CODEC.patch])) settle(world, base, { ...fields, stats: { [CODEC.patch]: stats } });
      else settle(world, base, fields);
      byId.set(change.id, base);
      continue;
    }
    const made: Record<string, unknown> = {};
    settle(world, made, change.fields);
    if (!spec.is(made)) throw new Error(`a new ${spec.name} entry is incomplete`);
    byId.set(change.id, made);
  }
  if (frame.order === null) return;
  const listed: T[] = [];
  for (const id of frame.order) {
    const entity: T | undefined = byId.get(id);
    if (entity !== undefined) listed.push(entity);
  }
  spec.set(world, [...keep, ...listed]);
}

export function applyFrame(world: World, frame: CopyFrame, hero: number): void {
  if (frame.hero !== hero) throw new Error(`a frame for hero ${frame.hero} reached hero ${hero}`);
  applySection(world, frame.section);
  applyCells(world, frame.cells);
  settle(world, world.player, frame.self);
  applyList(world, MONSTERS, frame.lists.monsters, []);
  applyList(world, NPCS, frame.lists.npcs, []);
  applyList(world, PROJECTILES, frame.lists.projectiles, []);
  applyList(world, MINIONS, frame.lists.minions, []);
  applyList(world, HAZARDS, frame.lists.hazards, []);
  applyList(world, AREAS, frame.lists.areas, []);
  applyList(world, WARDS, frame.lists.wards, []);
  applyList(world, MOMENTS, frame.lists.moments, []);
  applyList(world, GROUND, frame.lists.ground, []);
  applyList(world, OTHER_HEROES, frame.lists.heroes, [world.player]);
}
