import type { RawContent } from './parse.ts';
import { isFields } from './read.ts';
import type { Fields } from './read.ts';

export interface TextEntry {
  readonly source: string;
  readonly text: string;
}

export type ContentText = ReadonlyMap<string, TextEntry>;

export const TEXT_FIELDS: ReadonlySet<string> = new Set<string>(['name', 'description', 'text', 'label', 'title', 'line', 'prefix', 'hint', 'lockedHint', 'needs', 'holds', 'address', 'unnamed', 'waiting']);

export const TEXT_LISTS: readonly RegExp[] = [/^books\/[^/]+\/pages\/[^/]+\/lines\/[^/]+$/];

const PLACEHOLDER: RegExp = /\{[A-Za-z][A-Za-z0-9_]*\}/g;

function idOf(value: unknown): string | null {
  if (!isFields(value)) return null;
  const id: unknown = value['id'];
  return typeof id === 'string' ? id : null;
}

export function childKeys(list: readonly unknown[]): readonly string[] {
  const ids: readonly (string | null)[] = list.map(idOf);
  const counts: Map<string, number> = new Map<string, number>();
  for (const id of ids) if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1);
  return ids.map((id: string | null, index: number): string => (id !== null && counts.get(id) === 1 ? id : String(index)));
}

function isTextField(path: readonly string[]): boolean {
  const last: string | undefined = path[path.length - 1];
  return last !== undefined && TEXT_FIELDS.has(last);
}

function isTextListEntry(path: readonly string[]): boolean {
  const joined: string = path.join('/');
  return TEXT_LISTS.some((pattern: RegExp): boolean => pattern.test(joined));
}

function walk(value: unknown, path: readonly string[], visit: (path: readonly string[], text: string) => string): unknown {
  if (typeof value === 'string') return isTextField(path) ? visit(path, value) : value;
  if (Array.isArray(value)) {
    const list: readonly unknown[] = value;
    const keys: readonly string[] = childKeys(list);
    return list.map((entry: unknown, index: number): unknown => {
      const at: readonly string[] = [...path, keys[index] ?? String(index)];
      if (typeof entry === 'string') return isTextListEntry(at) ? visit(at, entry) : entry;
      return walk(entry, at, visit);
    });
  }
  if (isFields(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = walk(entry, [...path, key], visit);
    return out;
  }
  return value;
}

function zonesWith(zones: readonly unknown[], visit: (path: readonly string[], text: string) => string): readonly unknown[] {
  const keys: readonly string[] = childKeys(zones);
  return zones.map((zone: unknown, index: number): unknown => walk(zone, ['zones', keys[index] ?? String(index)], visit));
}

function mapContent(raw: RawContent, visit: (path: readonly string[], text: string) => string): RawContent {
  const over = (value: unknown, root: string): unknown => walk(value, [root], visit);
  return {
    skills: over(raw.skills, 'skills'),
    monsters: over(raw.monsters, 'monsters'),
    monsterMods: over(raw.monsterMods, 'monsterMods'),
    factions: over(raw.factions, 'factions'),
    items: over(raw.items, 'items'),
    skillTree: over(raw.skillTree, 'skillTree'),
    chart: over(raw.chart, 'chart'),
    rigs: raw.rigs,
    attachments: raw.attachments,
    wearables: raw.wearables,
    baseLayers: raw.baseLayers,
    surfaces: raw.surfaces,
    props: over(raw.props, 'props'),
    zones: zonesWith(raw.zones, visit),
    world: over(raw.world, 'world'),
    npcs: over(raw.npcs, 'npcs'),
    lines: over(raw.lines, 'lines'),
    quests: over(raw.quests, 'quests'),
    player: over(raw.player, 'player'),
    flasks: over(raw.flasks, 'flasks'),
    trade: over(raw.trade, 'trade'),
    books: over(raw.books, 'books'),
    moments: over(raw.moments, 'moments'),
    packRanks: over(raw.packRanks, 'packRanks'),
    runTable: over(raw.runTable, 'runTable'),
    tailwind: over(raw.tailwind, 'tailwind'),
    markers: raw.markers,
    minions: over(raw.minions, 'minions'),
  };
}

export function contentTextPaths(raw: RawContent): ReadonlyMap<string, string> {
  const found: Map<string, string> = new Map<string, string>();
  mapContent(raw, (path: readonly string[], text: string): string => {
    found.set(path.join('/'), text);
    return text;
  });
  return found;
}

export function placeholders(text: string): readonly string[] {
  return [...(text.match(PLACEHOLDER) ?? [])].toSorted();
}

export function fitsSource(entry: TextEntry, source: string): boolean {
  return entry.source === source && placeholders(entry.text).join() === placeholders(source).join();
}

export function withContentText(raw: RawContent, text: ContentText): RawContent {
  if (text.size === 0) return raw;
  return mapContent(raw, (path: readonly string[], source: string): string => {
    const entry: TextEntry | undefined = text.get(path.join('/'));
    return entry !== undefined && fitsSource(entry, source) ? entry.text : source;
  });
}

export function readContentText(value: unknown): ContentText {
  const out: Map<string, TextEntry> = new Map<string, TextEntry>();
  if (!isFields(value)) return out;
  const source: Fields = value;
  for (const [key, entry] of Object.entries(source)) {
    if (!Array.isArray(entry)) continue;
    const pair: readonly unknown[] = entry;
    const english: unknown = pair[0];
    const translated: unknown = pair[1];
    if (typeof english === 'string' && typeof translated === 'string' && translated.length > 0) out.set(key, { source: english, text: translated });
  }
  return out;
}
