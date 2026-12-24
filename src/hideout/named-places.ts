import type { AffixDef, Content, SkillDef } from '../../sim/content/types.ts';
import { stepsFrom } from '../hud/chart-steps.ts';
import { sourcePlaceName } from '../hud/place-names.ts';
import type { SourceOf } from '../hud/place-names.ts';

export const NAMED_PLACES = { shortest: 2, longEnough: 3 } as const;

export interface PlacePicks {
  readonly points: readonly string[];
  readonly idle: readonly string[];
}

export interface PlaceSpan {
  readonly start: number;
  readonly end: number;
  readonly place: string;
}

export interface Span {
  readonly start: number;
  readonly end: number;
}

export interface PlaceHolder {
  readonly allocated: readonly string[];
}

interface KnownName {
  readonly places: readonly string[];
  readonly shown: ReadonlySet<string>;
  readonly source: boolean;
  readonly shared: boolean;
}

interface NameEntry {
  readonly places: string[];
  readonly shown: Set<string>;
  source: boolean;
  readonly shared: boolean;
}

export interface PlaceNames {
  readonly content: Content;
  readonly known: ReadonlyMap<string, KnownName>;
  readonly pattern: RegExp;
}

interface Mention extends Span {
  readonly places: readonly string[];
}

const WORD: string = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}]';
const ARTICLE: RegExp = /^the\s+/i;
const APOSTROPHES: RegExp = /['\u2019]/g;
const CASED: RegExp = /^\p{L}/u;
const SENTENCE_START: RegExp = /(?:^|[.!?\u2026]['"\u201d\u00bb)]*)\s*['"\u201c\u00ab(]*$/;
const GAP: RegExp = /\s/;

function bare(name: string): string {
  return name.normalize('NFC').replace(ARTICLE, '').replaceAll(APOSTROPHES, "'");
}

function folded(name: string): string {
  return bare(name).toLowerCase();
}

function patternOf(name: string): string {
  return name.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll("'", "['\u2019]");
}

export function placeNames(content: Content, source: SourceOf): PlaceNames {
  const skills: readonly string[] = [...content.skills.values()].map((skill: SkillDef): string => folded(skill.name));
  const affixes: readonly string[] = [...content.affixes.values()].map((affix: AffixDef): string => folded(affix.label));
  const taken: ReadonlySet<string> = new Set<string>(skills.concat(affixes));
  const known: Map<string, NameEntry> = new Map<string, NameEntry>();
  for (const node of content.skillTree) {
    const original: string = sourcePlaceName(node, source);
    for (const name of new Set<string>([node.name, original])) {
      const key: string = folded(name);
      if (key.length < NAMED_PLACES.shortest) continue;
      const entry: NameEntry = known.get(key) ?? { places: [], shown: new Set<string>(), source: false, shared: taken.has(key) || taken.has(folded(node.name)) || taken.has(folded(original)) };
      if (!entry.places.includes(node.id)) entry.places.push(node.id);
      entry.shown.add(bare(name));
      entry.source ||= name === original;
      known.set(key, entry);
    }
  }
  const names: readonly string[] = [...known.values()].flatMap((entry: KnownName): readonly string[] => Array.from(entry.shown)).toSorted((a: string, b: string): number => b.length - a.length).map(patternOf);
  return { content, known, pattern: new RegExp(`(?<!${WORD})(?:${names.length === 0 ? '(?!)' : names.join('|')})(?!${WORD})`, 'giu') };
}

function plainlyNamed(said: string, before: string, known: KnownName): boolean {
  if (known.shared || !known.shown.has(bare(said))) return false;
  if (GAP.test(said)) return true;
  if (said.toLowerCase() === said.toUpperCase()) return said.length >= NAMED_PLACES.longEnough;
  return known.source && startsLarge(said) && !SENTENCE_START.test(before);
}

function startsLarge(said: string): boolean {
  const first: string = said.slice(0, 1);
  return !CASED.test(first) || first.toLowerCase() === first.toUpperCase() || first === first.toUpperCase();
}

function mentions(text: string, names: PlaceNames, picks: PlacePicks | null, taken: readonly Span[]): readonly Mention[] {
  const expected: ReadonlySet<string> = new Set<string>([...(picks?.points ?? []), ...(picks?.idle ?? [])]);
  const found: Mention[] = [];
  for (const match of text.matchAll(names.pattern)) {
    const said: string = match[0];
    const known: KnownName | undefined = names.known.get(folded(said));
    const start: number = match.index;
    const end: number = start + said.length;
    if (known === undefined || taken.some((span: Span): boolean => span.start < end && span.end > start)) continue;
    const awaited: boolean = known.places.some((id: string): boolean => expected.has(id)) && (GAP.test(said) || startsLarge(said));
    if (awaited || plainlyNamed(said, text.slice(0, start), known)) found.push({ start, end, places: known.places });
  }
  return found;
}

function closest(content: Content, holder: PlaceHolder, named: readonly string[], places: readonly string[]): string | null {
  const steps: ReadonlyMap<string, number> = stepsFrom(content, holder.allocated, named);
  const stepsTo = (id: string): number => steps.get(id) ?? Number.MAX_SAFE_INTEGER;
  return places.reduce<string | null>((best: string | null, id: string): string => (best === null || stepsTo(id) < stepsTo(best) ? id : best), null);
}

export function placeSpans(text: string, names: PlaceNames, holder: PlaceHolder, picks: PlacePicks | null, taken: readonly Span[] = []): readonly PlaceSpan[] {
  const named: string[] = [];
  const spans: PlaceSpan[] = [];
  const last: Map<readonly string[], string> = new Map<readonly string[], string>();
  for (const { start, end, places } of mentions(text, names, picks, taken)) {
    const free = (id: string): boolean => places.includes(id) && !named.includes(id);
    const open: readonly string[] = places.filter((id: string): boolean => free(id) && !holder.allocated.includes(id));
    const picked: string | undefined = picks?.points.find((id: string): boolean => open.includes(id)) ?? picks?.idle.find((id: string): boolean => free(id) && holder.allocated.includes(id));
    const place: string | null = picked ?? last.get(places) ?? closest(names.content, holder, named, open) ?? places.find(free) ?? places[0] ?? null;
    if (place === null) continue;
    last.set(places, place);
    if (!named.includes(place)) named.push(place);
    spans.push({ start, end, place });
  }
  return spans;
}
