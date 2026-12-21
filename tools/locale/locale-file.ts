import { isFields } from '../../sim/content/read.ts';
import type { PluralText, UiEntry } from '../../sim/text/translate.ts';
import { readUiEntry, uiEntryFits } from '../../src/locale/locale-pack.ts';

export type ContentPair = readonly [string, string];

export interface LocaleFile {
  readonly id: string;
  readonly name: string;
  readonly credit: string | null;
  readonly ui: ReadonlyMap<string, UiEntry>;
  readonly content: ReadonlyMap<string, ContentPair>;
}

export interface UiKey {
  readonly key: string;
  readonly one: string | null;
}

export interface Coverage {
  readonly contentOk: number;
  readonly contentMissing: readonly string[];
  readonly contentStale: readonly string[];
  readonly uiOk: number;
  readonly uiMissing: readonly string[];
  readonly uiUnused: readonly string[];
}

export interface Translations {
  readonly content: ReadonlyMap<string, string>;
  readonly ui: ReadonlyMap<string, UiEntry>;
}

export interface MergeResult {
  readonly file: LocaleFile;
  readonly rejected: readonly string[];
}

const QUOTED: string = String.raw`'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|\x60((?:\\.|[^\x60\\$])*)\x60`;
const SINGLE_CALL: RegExp = new RegExp(String.raw`\b(?:t|key)\(\s*(?:${QUOTED})\s*[,)]`, 'g');
const PLURAL_CALL: RegExp = new RegExp(String.raw`\btn\(\s*(?:${QUOTED})\s*,\s*(?:${QUOTED})\s*,`, 'g');

function unescape(text: string): string {
  return text.replace(/\\(.)/g, '$1');
}

function quoted(groups: readonly (string | undefined)[]): string | null {
  const found: string | undefined = groups.find((group: string | undefined): boolean => group !== undefined);
  return found === undefined ? null : unescape(found);
}

export function uiKeys(source: string): readonly UiKey[] {
  const out: UiKey[] = [];
  for (const match of source.matchAll(SINGLE_CALL)) {
    const text: string | null = quoted(match.slice(1, 4));
    if (text !== null) out.push({ key: text, one: null });
  }
  for (const match of source.matchAll(PLURAL_CALL)) {
    const one: string | null = quoted(match.slice(1, 4));
    const other: string | null = quoted(match.slice(4, 7));
    if (one !== null && other !== null) out.push({ key: other, one });
  }
  return out;
}

export function keyTable(sources: readonly string[]): ReadonlyMap<string, UiKey> {
  const out: Map<string, UiKey> = new Map<string, UiKey>();
  for (const source of sources) {
    for (const found of uiKeys(source)) {
      const known: UiKey | undefined = out.get(found.key);
      if (known === undefined || (known.one === null && found.one !== null)) out.set(found.key, found);
    }
  }
  return out;
}

function readPair(value: unknown): ContentPair | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const list: readonly unknown[] = value;
  const source: unknown = list[0];
  const text: unknown = list[1];
  if (typeof source !== 'string' || typeof text !== 'string' || text.length === 0) return null;
  return [source, text];
}

export function readLocaleFile(value: unknown): LocaleFile | null {
  if (!isFields(value)) return null;
  const id: unknown = value['id'];
  const name: unknown = value['name'];
  const credit: unknown = value['credit'];
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  const ui: Map<string, UiEntry> = new Map<string, UiEntry>();
  const rawUi: unknown = value['ui'];
  if (isFields(rawUi)) {
    for (const [source, entry] of Object.entries(rawUi)) {
      const read: UiEntry | null = readUiEntry(entry);
      if (read !== null) ui.set(source, read);
    }
  }
  const content: Map<string, ContentPair> = new Map<string, ContentPair>();
  const rawContent: unknown = value['content'];
  if (isFields(rawContent)) {
    for (const [path, pair] of Object.entries(rawContent)) {
      const read: ContentPair | null = readPair(pair);
      if (read !== null) content.set(path, read);
    }
  }
  return { id, name, credit: typeof credit === 'string' ? credit : null, ui, content };
}

function lines(entries: readonly string[]): string {
  return entries.length === 0 ? '' : `\n${entries.join(',\n')}\n `;
}

export function writeLocaleFile(file: LocaleFile): string {
  const head: string[] = [` "id": ${JSON.stringify(file.id)}`, ` "name": ${JSON.stringify(file.name)}`];
  if (file.credit !== null) head.push(` "credit": ${JSON.stringify(file.credit)}`);
  const ui: string[] = [...file.ui].map(([source, entry]: [string, UiEntry]): string => `  ${JSON.stringify(source)}: ${JSON.stringify(entry)}`);
  const content: string[] = [...file.content].map(([path, pair]: [string, ContentPair]): string => `  ${JSON.stringify(path)}: [${JSON.stringify(pair[0])}, ${JSON.stringify(pair[1])}]`);
  return `{\n${head.join(',\n')},\n "ui": {${lines(ui)}},\n "content": {${lines(content)}}\n}\n`;
}

export function coverage(file: LocaleFile, english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>): Coverage {
  const contentMissing: string[] = [];
  const contentStale: string[] = [];
  let contentOk: number = 0;
  for (const [path, source] of english) {
    if (source.length === 0) continue;
    const pair: ContentPair | undefined = file.content.get(path);
    if (pair === undefined) contentMissing.push(path);
    else if (pair[0] !== source) contentStale.push(path);
    else contentOk += 1;
  }
  const uiMissing: string[] = [...keys.keys()].filter((source: string): boolean => !file.ui.has(source));
  const uiUnused: string[] = [...file.ui.keys()].filter((source: string): boolean => !keys.has(source));
  return { contentOk, contentMissing, contentStale, uiOk: keys.size - uiMissing.length, uiMissing, uiUnused };
}

export function placeholdersFit(entry: UiEntry, source: string): boolean {
  return uiEntryFits(entry, source);
}

export function mergeTranslations(file: LocaleFile, english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>, next: Translations): MergeResult {
  const rejected: string[] = [];
  const content: Map<string, ContentPair> = new Map<string, ContentPair>(file.content);
  for (const [path, text] of next.content) {
    const source: string | undefined = english.get(path);
    if (source === undefined || text.length === 0 || !placeholdersFit(text, source)) rejected.push(path);
    else content.set(path, [source, text]);
  }
  const ui: Map<string, UiEntry> = new Map<string, UiEntry>(file.ui);
  for (const [source, entry] of next.ui) {
    if (!keys.has(source) || readUiEntry(entry) === null || !placeholdersFit(entry, source)) rejected.push(source);
    else ui.set(source, entry);
  }
  const ordered: Map<string, ContentPair> = new Map<string, ContentPair>();
  for (const [path, pair] of content) if (file.content.has(path)) ordered.set(path, pair);
  for (const path of english.keys()) {
    const pair: ContentPair | undefined = content.get(path);
    if (pair !== undefined && !ordered.has(path)) ordered.set(path, pair);
  }
  return { file: { ...file, ui, content: ordered }, rejected };
}

const STRETCH: Readonly<Record<string, string>> = { a: 'á', e: 'ë', i: 'ï', o: 'ö', u: 'ü', A: 'Å', E: 'Ë', O: 'Ø', U: 'Ü' };
const GROWTH: number = 0.35;

export function pseudoText(source: string): string {
  const parts: string[] = source.split(/(\{[A-Za-z][A-Za-z0-9_]*\})/);
  const body: string = parts.map((part: string): string => (part.startsWith('{') ? part : part.replace(/[aeiouAEOU]/g, (letter: string): string => STRETCH[letter] ?? letter))).join('');
  const letters: number = source.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g, '').length;
  return `⟦${body}${'·'.repeat(Math.ceil(letters * GROWTH))}⟧`;
}

function pseudoEntry(found: UiKey): UiEntry {
  if (found.one === null) return pseudoText(found.key);
  const plural: PluralText = { one: pseudoText(found.one), other: pseudoText(found.key) };
  return plural;
}

export function pseudoLocale(id: string, english: ReadonlyMap<string, string>, keys: ReadonlyMap<string, UiKey>): LocaleFile {
  const content: Map<string, ContentPair> = new Map<string, ContentPair>();
  for (const [path, source] of english) content.set(path, [source, pseudoText(source)]);
  const ui: Map<string, UiEntry> = new Map<string, UiEntry>();
  for (const found of keys.values()) ui.set(found.key, pseudoEntry(found));
  return { id, name: 'Pseudo', credit: null, ui, content };
}
