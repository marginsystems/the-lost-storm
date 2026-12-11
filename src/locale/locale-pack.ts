import { placeholders, readContentText } from '../../sim/content/content-text.ts';
import type { ContentText, TextEntry } from '../../sim/content/content-text.ts';
import { isFields } from '../../sim/content/read.ts';
import type { LocaleId } from './locales.ts';
import { PLURAL_FORMS } from '../../sim/text/translate.ts';
import type { PluralForm, PluralText, UiEntry, UiText } from '../../sim/text/translate.ts';

export interface LocalePack {
  readonly id: LocaleId;
  readonly content: ContentText;
  readonly ui: UiText;
}

export function englishPack(): LocalePack {
  return { id: 'en', content: new Map<string, TextEntry>(), ui: new Map<string, UiEntry>() };
}

export function readPluralText(value: unknown): PluralText | null {
  if (!isFields(value)) return null;
  const other: unknown = value['other'];
  if (typeof other !== 'string' || other.length === 0) return null;
  const forms: Partial<Record<PluralForm, string>> = {};
  for (const form of PLURAL_FORMS) {
    const text: unknown = value[form];
    if (typeof text === 'string' && text.length > 0) forms[form] = text;
  }
  return { ...forms, other };
}

export function readUiEntry(value: unknown): UiEntry | null {
  if (typeof value === 'string') return value.length > 0 ? value : null;
  return readPluralText(value);
}

const COUNT: string = '{count}';

function sameSet(found: readonly string[], expected: readonly string[]): boolean {
  const have: ReadonlySet<string> = new Set<string>(found);
  return have.size === new Set<string>(expected).size && expected.every((name: string): boolean => have.has(name));
}

export function uiEntryFits(entry: UiEntry, source: string): boolean {
  const expected: readonly string[] = placeholders(source);
  if (typeof entry === 'string') return sameSet(placeholders(entry), expected);
  const required: readonly string[] = expected.filter((name: string): boolean => name !== COUNT);
  return Object.entries(entry).every(([form, text]: [string, string]): boolean => {
    const found: readonly string[] = placeholders(text);
    if (form === 'other') return sameSet(found, expected);
    return found.every((name: string): boolean => expected.includes(name)) && required.every((name: string): boolean => found.includes(name));
  });
}

export function readUiText(value: unknown): UiText {
  const out: Map<string, UiEntry> = new Map<string, UiEntry>();
  if (!isFields(value)) return out;
  for (const [source, text] of Object.entries(value)) {
    const entry: UiEntry | null = readUiEntry(text);
    if (entry !== null) out.set(source, entry);
  }
  return out;
}

export function readLocalePack(id: LocaleId, value: unknown): LocalePack {
  if (!isFields(value)) return englishPack();
  return { id, content: readContentText(value['content']), ui: readUiText(value['ui']) };
}
