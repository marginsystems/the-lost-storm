import raw from '../../data/descent-scenes.json' with { type: 'json' };
import { byId, ContentError, each, fields, nullableText, positive, text, textList, type Fields } from './read.ts';

export interface VergePair {
  readonly main: string;
  readonly detail: string;
  readonly spacing: number;
}

interface Trail {
  readonly id: string;
  readonly pairs: readonly VergePair[];
}

export interface DescentScene {
  readonly trail: readonly VergePair[];
  readonly id: string;
  readonly rim: readonly string[];
  readonly boundary: string;
  readonly bank: string;
  readonly road: string;
  readonly verge: string;
  readonly court: string;
  readonly landmark: string;
  readonly ruin: string;
  readonly rubble: string;
  readonly lamp: string;
}

export interface ScenePair {
  readonly scene: DescentScene;
  readonly alternate: DescentScene;
}

export interface SceneHost extends ScenePair {
  readonly startsWith: readonly string[];
  readonly zones: readonly string[];
}

export interface DescentScenes {
  readonly scenes: ReadonlyMap<string, DescentScene>;
  readonly hosts: readonly SceneHost[];
  readonly otherwise: ScenePair;
}

function readTrail(value: unknown, where: string): Trail {
  const row: Fields = fields(value, where);
  const pairs = each(row['pairs'], `${where}.pairs`, (entry: unknown, at: string): VergePair => {
    const pair: Fields = fields(entry, at);
    return { main: text(pair, 'main', at), detail: text(pair, 'detail', at), spacing: positive(pair, 'spacing', at) };
  });
  if (pairs.length === 0) throw new ContentError(where, 'expected roadside details');
  return { id: text(row, 'id', where), pairs };
}

function readScene(value: unknown, where: string, trails: ReadonlyMap<string, Trail>): DescentScene {
  const row: Fields = fields(value, where);
  const name = nullableText(row, 'trail', where);
  const trail: readonly VergePair[] | undefined = name === null ? [] : trails.get(name)?.pairs;
  if (trail === undefined) throw new ContentError(`${where}.trail`, 'expected the id of a trail');
  return {
    trail,
    id: text(row, 'id', where),
    rim: textList(row, 'rim', where),
    boundary: text(row, 'boundary', where),
    bank: text(row, 'bank', where),
    road: text(row, 'road', where),
    verge: text(row, 'verge', where),
    court: text(row, 'court', where),
    landmark: text(row, 'landmark', where),
    ruin: text(row, 'ruin', where),
    rubble: text(row, 'rubble', where),
    lamp: text(row, 'lamp', where),
  };
}

export function readDescentScenes(value: unknown): DescentScenes {
  const source: Fields = fields(value, 'descent scenes');
  const trails = byId(each(source['trails'], 'descent trails', readTrail), 'descent trails');
  const scenes = byId(each(source['scenes'], 'descent scenes',
    (entry: unknown, where: string): DescentScene => readScene(entry, where, trails)), 'descent scenes');
  const named = (row: Fields, key: string, where: string): DescentScene => {
    const scene: DescentScene | undefined = scenes.get(text(row, key, where));
    if (scene === undefined) throw new ContentError(`${where}.${key}`, 'expected the id of a scene');
    return scene;
  };
  const pair = (entry: unknown, where: string): ScenePair => {
    const row: Fields = fields(entry, where);
    return { scene: named(row, 'scene', where), alternate: named(row, 'alternate', where) };
  };
  return {
    scenes,
    hosts: each(source['hosts'], 'descent hosts', (entry: unknown, where: string): SceneHost => {
      const row: Fields = fields(entry, where);
      return { startsWith: textList(row, 'startsWith', where), zones: textList(row, 'zones', where), ...pair(entry, where) };
    }),
    otherwise: pair(source['otherwise'], 'descent scenes.otherwise'),
  };
}

export const DESCENT_SCENES: DescentScenes = readDescentScenes(raw);
