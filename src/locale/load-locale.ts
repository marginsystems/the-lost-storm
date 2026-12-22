import type { KeyValueStore } from '../backend/backend.ts';
import { englishPack, readLocalePack } from './locale-pack.ts';
import { setUiText } from '../../sim/text/translate.ts';
import type { LocalePack } from './locale-pack.ts';
import { keepSourceText } from './source-text.ts';
import { LANGUAGE_KEY, pickLocale } from './locales.ts';
import type { LocaleId } from './locales.ts';

export type TranslatedId = Exclude<LocaleId, 'en'>;

const PACK_FILES: Readonly<Record<TranslatedId, () => Promise<unknown>>> = {
  de: async (): Promise<unknown> => (await import('../../data/locales/de.json', { with: { type: 'json' } })).default,
  es: async (): Promise<unknown> => (await import('../../data/locales/es.json', { with: { type: 'json' } })).default,
  fr: async (): Promise<unknown> => (await import('../../data/locales/fr.json', { with: { type: 'json' } })).default,
  pt: async (): Promise<unknown> => (await import('../../data/locales/pt.json', { with: { type: 'json' } })).default,
  ru: async (): Promise<unknown> => (await import('../../data/locales/ru.json', { with: { type: 'json' } })).default,
  tr: async (): Promise<unknown> => (await import('../../data/locales/tr.json', { with: { type: 'json' } })).default,
  ja: async (): Promise<unknown> => (await import('../../data/locales/ja.json', { with: { type: 'json' } })).default,
  ko: async (): Promise<unknown> => (await import('../../data/locales/ko.json', { with: { type: 'json' } })).default,
  zh: async (): Promise<unknown> => (await import('../../data/locales/zh.json', { with: { type: 'json' } })).default,
};

async function packFile(id: TranslatedId): Promise<unknown> {
  return PACK_FILES[id]();
}

export async function loadLocale(id: LocaleId): Promise<LocalePack> {
  if (id === 'en') return englishPack();
  try {
    return readLocalePack(id, await packFile(id));
  } catch {
    return englishPack();
  }
}

export function chosenLocale(store: KeyValueStore, languages: readonly string[]): LocaleId {
  return pickLocale(store.read(LANGUAGE_KEY), languages);
}

export function chooseLocale(store: KeyValueStore, id: LocaleId): boolean {
  return store.write(LANGUAGE_KEY, id);
}

export interface LanguageSwitch {
  readonly current: LocaleId;
  choose(id: LocaleId): boolean;
}

export async function startLocale(store: KeyValueStore, languages: readonly string[], root: { lang: string }): Promise<LocalePack> {
  const pack: LocalePack = await loadLocale(chosenLocale(store, languages));
  setUiText(pack.ui, pack.id);
  keepSourceText(pack.content);
  root.lang = pack.id;
  return pack;
}

export function languageSwitch(current: LocaleId, store: KeyValueStore, leave: () => void): LanguageSwitch {
  return {
    current,
    choose: (id: LocaleId): boolean => {
      if (!chooseLocale(store, id)) return false;
      leave();
      return true;
    },
  };
}
