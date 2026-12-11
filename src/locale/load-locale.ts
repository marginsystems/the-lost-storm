import type { KeyValueStore } from '../backend/backend.ts';
import { englishPack, readLocalePack } from './locale-pack.ts';
import { setUiText } from '../../sim/text/translate.ts';
import type { LocalePack } from './locale-pack.ts';
import { LANGUAGE_KEY, pickLocale } from './locales.ts';
import type { LocaleId } from './locales.ts';

export type TranslatedId = Exclude<LocaleId, 'en'>;

const PACK_FILES: Readonly<Record<TranslatedId, () => Promise<unknown>>> = {
  ko: async (): Promise<unknown> => (await import('../../data/locales/ko.json', { with: { type: 'json' } })).default,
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
