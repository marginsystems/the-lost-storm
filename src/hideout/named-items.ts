import type { ItemInstance } from '../../sim/world/types.ts';

export const NAMED_ITEMS = { shortest: 4, near: 20 } as const;

export interface OwnedItem {
  readonly item: ItemInstance;
  readonly worn: boolean;
}

export interface NamedPart {
  readonly text: string;
  readonly item: ItemInstance | null;
  readonly points: readonly number[];
}

const WORD: string = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}]';
const ARTICLE: RegExp = /^the\s+/i;
const LEVEL_BEFORE: RegExp = new RegExp(`(\\d{1,3})[^\\d.!?]{0,${NAMED_ITEMS.near}}$`);
const LEVEL_AFTER: RegExp = new RegExp(`^[^\\d.!?]{0,${NAMED_ITEMS.near}}(\\d{1,3})`);
const STATED_BEFORE: RegExp = /\blevel\s+(\d{1,3})\s+$/i;
const STATED_AFTER: RegExp = /^[\s,(]*(?:item\s+)?level\s+(\d{1,3})\b/i;

function plain(text: string): NamedPart {
  return { text, item: null, points: [] };
}

function escaped(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function byName(owned: readonly OwnedItem[], namesOf: (item: ItemInstance) => readonly string[]): ReadonlyMap<string, readonly OwnedItem[]> {
  const found: Map<string, OwnedItem[]> = new Map<string, OwnedItem[]>();
  for (const entry of owned) {
    const names: ReadonlySet<string> = new Set<string>(namesOf(entry.item).map((name: string): string => name.replace(ARTICLE, '').toLowerCase()));
    for (const name of names) {
      if (name.length < NAMED_ITEMS.shortest) continue;
      const same: OwnedItem[] | undefined = found.get(name);
      if (same === undefined) found.set(name, [entry]);
      else same.push(entry);
    }
  }
  return found;
}

function meant(same: readonly OwnedItem[], before: string, after: string): readonly OwnedItem[] {
  const stated: string | undefined = STATED_AFTER.exec(after)?.[1] ?? STATED_BEFORE.exec(before)?.[1];
  const candidates: readonly OwnedItem[] = stated === undefined ? same : same.filter((entry: OwnedItem): boolean => entry.item.level === Number(stated));
  const levels: ReadonlySet<number> = new Set<number>([LEVEL_BEFORE.exec(before)?.[1], LEVEL_AFTER.exec(after)?.[1]].flatMap((digits: string | undefined): number[] => (digits === undefined ? [] : [Number(digits)])));
  const exact: readonly OwnedItem[] = candidates.filter((entry: OwnedItem): boolean => levels.has(entry.item.level));
  return (exact.length > 0 ? exact : candidates).toSorted((a: OwnedItem, b: OwnedItem): number => (a.worn === b.worn ? b.item.level - a.item.level : Number(a.worn) - Number(b.worn)));
}

export function namedParts(text: string, owned: readonly OwnedItem[], namesOf: (item: ItemInstance) => readonly string[]): readonly NamedPart[] {
  const known: ReadonlyMap<string, readonly OwnedItem[]> = byName(owned, namesOf);
  if (known.size === 0) return [plain(text)];
  const names: readonly string[] = [...known.keys()].toSorted((a: string, b: string): number => b.length - a.length).map(escaped);
  const parts: NamedPart[] = [];
  let from: number = 0;
  for (const match of text.matchAll(new RegExp(`(?<!${WORD})(?:${names.join('|')})(?!${WORD})`, 'giu'))) {
    const name: string = match[0];
    const end: number = match.index + name.length;
    const found: readonly OwnedItem[] = meant(known.get(name.toLowerCase()) ?? [], text.slice(from, match.index), text.slice(end));
    const first: OwnedItem | undefined = found[0];
    if (first === undefined) continue;
    if (match.index > from) parts.push(plain(text.slice(from, match.index)));
    parts.push({ text: name, item: first.item, points: found.filter((entry: OwnedItem): boolean => !entry.worn).map((entry: OwnedItem): number => entry.item.uid) });
    from = end;
  }
  if (from < text.length) parts.push(plain(text.slice(from)));
  return parts;
}
