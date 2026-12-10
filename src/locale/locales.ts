export const LOCALE_IDS = ['en', 'ko'] as const;
export type LocaleId = (typeof LOCALE_IDS)[number];

export interface LocaleInfo {
  readonly id: LocaleId;
  readonly name: string;
}

export const LOCALES: readonly LocaleInfo[] = [
  { id: 'en', name: 'English' },
  { id: 'ko', name: '한국어' },
];

export const LANGUAGE_KEY: string = 'the-lost-storm.language.v1';

export function readLocaleId(value: string | null): LocaleId | null {
  if (value === null) return null;
  const primary: string = value.trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return LOCALE_IDS.find((id: LocaleId): boolean => id === primary) ?? null;
}

export function pickLocale(saved: string | null, languages: readonly string[]): LocaleId {
  const chosen: LocaleId | null = readLocaleId(saved);
  if (chosen !== null) return chosen;
  for (const language of languages) {
    const found: LocaleId | null = readLocaleId(language);
    if (found !== null) return found;
  }
  return 'en';
}
