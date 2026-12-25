import raw from '../../data/hints.json' with { type: 'json' };
import type { Fields } from './read.ts';
import type { SkillUnlock } from './shape-types.ts';
import { ContentError, each, fields, items, numeric, text, textList, flag, choice } from './read.ts';
import type { FlaskResource } from './flasks.ts';
import { FLASK_RESOURCES } from './flasks.ts';
import type { Content } from './types.ts';

export const HINT_PANELS = ['inventory', 'tree', 'map'] as const;
export type HintPanel = (typeof HINT_PANELS)[number];

export const STATIC_KEYS = ['inventory', 'tree', 'map', 'flask', 'names'] as const;
export const SLOT_KEY: RegExp = /^slot_([1-9])$/;
export const DEVICE_WORDS: RegExp = /\b(click\w*|press(es|ed|ing)?|mouse|mice|keyboards?|keys?|tap(s|ped|ping)?|drag\w*|swip\w*|touch\w*)\b/i;

export type HintTrigger =
  | { readonly type: 'game_started' }
  | { readonly type: 'objective_person' }
  | { readonly type: 'objective_exit' }
  | { readonly type: 'waypoint_near'; readonly range: number }
  | { readonly type: 'monster_near'; readonly range: number }
  | { readonly type: 'item_near'; readonly range: number }
  | { readonly type: 'skill_point' }
  | { readonly type: 'skill_learned'; readonly skill: string; readonly threat: number | null }
  | { readonly type: 'slot_filled'; readonly slot: number }
  | { readonly type: 'gear_in_bag' }
  | { readonly type: 'low_life'; readonly fraction: number; readonly flask: FlaskResource | null }
  | { readonly type: 'player_dead' }
  | { readonly type: 'in_moment' }
  | { readonly type: 'strayed_moment' }
  | { readonly type: 'chest_moment' }
  | { readonly type: 'flask_upgrade'; readonly range: number };

export type HintDone =
  | { readonly type: 'moved'; readonly distance: number }
  | { readonly type: 'talked' }
  | { readonly type: 'panel'; readonly panel: HintPanel }
  | { readonly type: 'zone_changed' }
  | { readonly type: 'skills_used'; readonly slots: readonly number[] }
  | { readonly type: 'picked_up' }
  | { readonly type: 'equipped' }
  | { readonly type: 'allocated' }
  | { readonly type: 'drank'; readonly flask: FlaskResource | null }
  | { readonly type: 'alive' }
  | { readonly type: 'moment_over' }
  | { readonly type: 'moment_won' }
  | { readonly type: 'flask_upgraded' };

export const WHEN_IGNORED = ['passes', 'stays', 'returns'] as const;
export type WhenIgnored = (typeof WHEN_IGNORED)[number];

export type HintInputDef = { readonly type: 'none' } | { readonly type: 'walk' } | { readonly type: 'point' } | { readonly type: 'press'; readonly key: string } | { readonly type: 'hold'; readonly key: string };

export interface HintDef {
  readonly id: string;
  readonly trigger: HintTrigger;
  readonly text: string;
  readonly input: HintInputDef;
  readonly done: HintDone;
  readonly after: readonly string[];
  readonly forNewPlayers: boolean;
  readonly lapses: boolean;
  readonly whenIgnored: WhenIgnored;
  readonly perSession: boolean;
}

export interface HintsDef {
  readonly hints: readonly HintDef[];
}

function readTrigger(value: unknown, where: string): HintTrigger {
  const source: Fields = fields(value, where);
  const type = choice(source, 'type', ['game_started', 'objective_person', 'objective_exit', 'waypoint_near', 'monster_near', 'item_near', 'skill_point', 'skill_learned', 'slot_filled', 'gear_in_bag', 'low_life', 'player_dead', 'in_moment', 'strayed_moment', 'chest_moment', 'flask_upgrade'] as const, where);
  let trigger: HintTrigger;
  switch (type) {
    case 'game_started':
    case 'objective_person':
    case 'objective_exit':
    case 'skill_point':
    case 'gear_in_bag':
    case 'player_dead':
    case 'in_moment':
    case 'strayed_moment':
    case 'chest_moment':
      trigger = { type };
      break;
    case 'waypoint_near':
    case 'monster_near':
    case 'item_near':
    case 'flask_upgrade':
      trigger = { type, range: numeric(source, 'range', where) };
      break;
    case 'skill_learned':
      trigger = { type, skill: text(source, 'skill', where), threat: source['threat'] === undefined ? null : numeric(source, 'threat', where) };
      break;
    case 'slot_filled':
      trigger = { type, slot: numeric(source, 'slot', where) };
      break;
    case 'low_life':
      trigger = { type, fraction: numeric(source, 'fraction', where), flask: source['flask'] === null ? null : choice(source, 'flask', FLASK_RESOURCES, where) };
      break;
  }
  return trigger;
}

function readSlots(value: unknown, where: string): number[] {
  return items(value, where).map((slot: unknown): number => {
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 0) throw new ContentError(where, 'expected slot numbers');
    return slot;
  });
}

function readDone(value: unknown, where: string): HintDone {
  const source: Fields = fields(value, where);
  const type = choice(source, 'type', ['moved', 'talked', 'panel', 'zone_changed', 'skills_used', 'picked_up', 'equipped', 'allocated', 'drank', 'alive', 'moment_over', 'moment_won', 'flask_upgraded'] as const, where);
  let done: HintDone;
  switch (type) {
    case 'talked':
    case 'zone_changed':
    case 'picked_up':
    case 'equipped':
    case 'allocated':
    case 'alive':
    case 'moment_over':
    case 'moment_won':
    case 'flask_upgraded':
      done = { type };
      break;
    case 'moved':
      done = { type, distance: numeric(source, 'distance', where) };
      break;
    case 'panel':
      done = { type, panel: choice(source, 'panel', HINT_PANELS, where) };
      break;
    case 'skills_used':
      done = { type, slots: readSlots(source['slots'], `${where}.slots`) };
      break;
    case 'drank':
      done = { type, flask: source['flask'] === null ? null : choice(source, 'flask', FLASK_RESOURCES, where) };
      break;
  }
  return done;
}

function readInput(value: unknown, where: string): HintInputDef {
  const source: Fields = fields(value, where);
  const type = choice(source, 'type', ['none', 'walk', 'point', 'press', 'hold'] as const, where);
  return type === 'press' || type === 'hold' ? { type, key: text(source, 'key', where) } : { type };
}

function readHint(value: unknown, where: string): HintDef {
  const source: Fields = fields(value, where);
  return {
    id: text(source, 'id', where),
    trigger: readTrigger(source['trigger'], `${where}.trigger`),
    text: text(source, 'text', where),
    input: readInput(source['input'], `${where}.input`),
    done: readDone(source['done'], `${where}.done`),
    after: textList(source, 'after', where),
    forNewPlayers: flag(source, 'forNewPlayers', where),
    lapses: flag(source, 'lapses', where),
    whenIgnored: source['whenIgnored'] === undefined ? 'passes' : choice(source, 'whenIgnored', WHEN_IGNORED, where),
    perSession: source['perSession'] === undefined ? false : flag(source, 'perSession', where),
  };
}

export function parseHints(value: unknown): HintsDef {
  const source: Fields = fields(value, 'hints');
  const hints: HintDef[] = each(source['hints'], 'hints.hints', readHint);
  const ids: Set<string> = new Set<string>();
  for (const hint of hints) {
    if (ids.has(hint.id)) throw new ContentError('hints', `duplicate id ${hint.id}`);
    for (const earlier of hint.after) {
      if (!ids.has(earlier)) throw new ContentError(`hints.${hint.id}`, `after ${earlier} must come earlier in the file`);
    }
    ids.add(hint.id);
  }
  return { hints };
}

function knownKey(name: string, slots: number): boolean {
  const slot: RegExpMatchArray | null = name.match(SLOT_KEY);
  return STATIC_KEYS.some((known: string): boolean => known === name) || (slot !== null && Number(slot[1]) <= slots);
}

export function hintProblems(defs: HintsDef, content: Content): string[] {
  const problems: string[] = [];
  const slots: number = content.player.skillBar.length;
  for (const hint of defs.hints) {
    const trigger: HintTrigger = hint.trigger;
    if (trigger.type === 'skill_learned' && !content.player.skillBook.some((entry: SkillUnlock): boolean => entry.skill === trigger.skill)) problems.push(`${hint.id}: skill ${trigger.skill} is not in the skill book`);
    if (trigger.type === 'slot_filled' && !(Number.isInteger(trigger.slot) && trigger.slot >= 0 && trigger.slot < slots)) problems.push(`${hint.id}: skill slot ${trigger.slot} does not exist`);
    if (hint.done.type === 'skills_used') {
      for (const slot of hint.done.slots) {
        if (slot >= slots) problems.push(`${hint.id}: skill slot ${slot} does not exist`);
      }
    }
    if ((hint.input.type === 'press' || hint.input.type === 'hold') && !knownKey(hint.input.key, slots)) problems.push(`${hint.id}: unknown key ${hint.input.key}`);
    if (DEVICE_WORDS.test(hint.text)) problems.push(`${hint.id}: the words name a device action, which the drawn input already shows`);
  }
  return problems;
}

export function hintSources(defs: HintsDef): readonly string[] {
  return [...new Set<string>(defs.hints.map((hint: HintDef): string => hint.text))];
}

export function loadHints(content: Content): HintsDef {
  const defs: HintsDef = parseHints(raw);
  const problems: string[] = hintProblems(defs, content);
  if (problems.length > 0) throw new ContentError('hints', problems.join('; '));
  return defs;
}
