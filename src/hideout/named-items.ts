import type { ItemInstance } from '../../sim/world/types.ts';
import { saidOf, sentenceAfter, sentenceBefore, statedLevel } from './item-words.ts';
import type { Said } from './item-words.ts';
import { literal, saidLines } from './named-lines.ts';
import type { LineNames } from './named-lines.ts';

export const NAMED_ITEMS = { shortest: 4, near: 20 } as const;

export interface OwnedItem {
  readonly item: ItemInstance;
  readonly worn: boolean;
}

export interface CopyHints {
  readonly lines: LineNames | null;
  readonly advised: readonly number[];
}

export interface NamedPart {
  readonly text: string;
  readonly item: ItemInstance | null;
  readonly unsure: boolean;
}

export type NamesOf = (item: ItemInstance) => readonly string[];

interface Described {
  readonly said: Said;
  readonly level: number | null;
  readonly near: ReadonlySet<number>;
  readonly lines: readonly string[];
}

const NO_HINTS: CopyHints = { lines: null, advised: [] };
const WORD: string = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}]';
const ARTICLE: RegExp = /^the\s+/i;
const NUMBER_BEFORE: RegExp = new RegExp(`(\\d{1,3})(?!\\d|\\s*[%\uff05])[^\\d.!?]{0,${NAMED_ITEMS.near}}$`);
const NUMBER_AFTER: RegExp = new RegExp(`^[^\\d.!?]{0,${NAMED_ITEMS.near}}(\\d{1,3})(?!\\d|\\s*[%\uff05])`);

function plain(text: string): NamedPart {
  return { text, item: null, unsure: false };
}

function byName(owned: readonly OwnedItem[], namesOf: NamesOf): ReadonlyMap<string, readonly OwnedItem[]> {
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

function describedBy(before: string, since: string, after: string, until: string, lines: LineNames | null): Described {
  const rest: string = sentenceAfter(after);
  const heard: Said = saidOf(sentenceBefore(before), rest);
  const said: Said = heard === 'off' && saidOf(sentenceBefore(since), rest) !== 'off' ? 'wear' : heard;
  const near: readonly number[] = [NUMBER_BEFORE.exec(since)?.[1], NUMBER_AFTER.exec(until)?.[1]].flatMap((digits: string | undefined): number[] => (digits === undefined ? [] : [Number(digits)]));
  return { said, level: statedLevel(since, until), near: new Set<number>(near), lines: lines === null ? [] : saidLines(sentenceAfter(until), lines) };
}

function copiesMeant(same: readonly OwnedItem[], told: Described, hints: CopyHints): readonly OwnedItem[] {
  if (told.said === 'hunt') return [];
  const levelled: readonly OwnedItem[] = told.level === null ? same : same.filter((entry: OwnedItem): boolean => entry.item.level === told.level);
  const lined: readonly OwnedItem[] = levelled.filter((entry: OwnedItem): boolean => {
    const has: ReadonlySet<string> | undefined = told.lines.length === 0 ? undefined : hints.lines?.of(entry.item);
    return has === undefined || told.lines.every((line: string): boolean => has.has(line));
  });
  const left: readonly OwnedItem[] = lined.length > 0 || told.said === null ? lined : levelled;
  const ranks = ({ item, worn }: OwnedItem): readonly number[] => {
    const advised: number = hints.advised.indexOf(item.uid);
    return [told.said === 'off' && !worn ? 1 : 0, advised < 0 ? hints.advised.length : advised, told.near.has(item.level) ? 0 : 1, worn ? 1 : 0, -item.level];
  };
  return left.toSorted((a: OwnedItem, b: OwnedItem): number => {
    const other: readonly number[] = ranks(b);
    return ranks(a).map((rank: number, index: number): number => rank - (other[index] ?? 0)).find((gap: number): boolean => gap !== 0) ?? 0;
  });
}

export function namedParts(text: string, owned: readonly OwnedItem[], namesOf: NamesOf, hints: CopyHints = NO_HINTS): readonly NamedPart[] {
  const known: ReadonlyMap<string, readonly OwnedItem[]> = byName(owned, namesOf);
  if (known.size === 0) return [plain(text)];
  const names: readonly string[] = [...known.keys()].toSorted((a: string, b: string): number => b.length - a.length).map(literal);
  const matches: readonly RegExpExecArray[] = [...text.matchAll(new RegExp(`(?<!${WORD})(?:${names.join('|')})(?!${WORD})`, 'giu'))];
  const parts: NamedPart[] = [];
  let from: number = 0;
  let since: number = 0;
  for (const [index, match] of matches.entries()) {
    const name: string = match[0];
    const end: number = match.index + name.length;
    const told: Described = describedBy(text.slice(0, match.index), text.slice(since, match.index), text.slice(end), text.slice(end, matches[index + 1]?.index), hints.lines);
    const copies: readonly OwnedItem[] = copiesMeant(known.get(name.toLowerCase()) ?? [], told, hints);
    const [first]: readonly OwnedItem[] = copies;
    since = end;
    if (first === undefined) continue;
    if (match.index > from) parts.push(plain(text.slice(from, match.index)));
    parts.push({ text: name, item: first.item, unsure: copies.length > 1 && told.level === null });
    from = end;
  }
  if (from < text.length) parts.push(plain(text.slice(from)));
  return parts;
}
