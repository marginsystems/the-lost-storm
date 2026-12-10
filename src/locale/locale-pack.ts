import { readContentText } from '../../sim/content/content-text.ts';
import type { ContentText, TextEntry } from '../../sim/content/content-text.ts';
import { isFields } from '../../sim/content/read.ts';
import type { LocaleId } from './locales.ts';
import type { UiText } from './translate.ts';

export interface LocalePack {
  readonly id: LocaleId;
  readonly content: ContentText;
  readonly ui: UiText;
}

export function englishPack(): LocalePack {
  return { id: 'en', content: new Map<string, TextEntry>(), ui: new Map<string, string>() };
}

export function readUiText(value: unknown): UiText {
  const out: Map<string, string> = new Map<string, string>();
  if (!isFields(value)) return out;
  for (const [source, text] of Object.entries(value)) if (typeof text === 'string' && text.length > 0) out.set(source, text);
  return out;
}

export function readLocalePack(id: LocaleId, value: unknown): LocalePack {
  if (!isFields(value)) return englishPack();
  return { id, content: readContentText(value['content']), ui: readUiText(value['ui']) };
}
