import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent, RAW_CONTENT } from '../../sim/content/content.ts';
import { contentTextPaths, placeholders } from '../../sim/content/content-text.ts';
import type { Content } from '../../sim/content/types.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { chooseLocale, chosenLocale, languageSwitch, loadLocale, startLocale } from './load-locale.ts';
import type { LanguageSwitch } from './load-locale.ts';
import { t } from '../../sim/text/translate.ts';
import { uiEntryFits } from './locale-pack.ts';
import type { LocalePack } from './locale-pack.ts';
import { LANGUAGE_KEY, LOCALE_IDS } from './locales.ts';
import type { LocaleId } from './locales.ts';

function memoryStore(writable: boolean = true): KeyValueStore {
  const values: Map<string, string> = new Map<string, string>();
  return {
    read: (key: string): string | null => values.get(key) ?? null,
    write: (key: string, value: string): boolean => {
      if (!writable) return false;
      values.set(key, value);
      return true;
    },
    remove: (key: string): void => void values.delete(key),
  };
}

void test('a chosen language is kept for the next visit', (): void => {
  const store: KeyValueStore = memoryStore();
  assert.equal(chosenLocale(store, ['ko-KR']), 'ko');
  chooseLocale(store, 'en');
  assert.equal(store.read(LANGUAGE_KEY), 'en');
  assert.equal(chosenLocale(store, ['ko-KR']), 'en');
});

void test('English loads no text', async (): Promise<void> => {
  const pack: LocalePack = await loadLocale('en');
  assert.equal(pack.content.size, 0);
  assert.equal(pack.ui.size, 0);
});

void test('every shipped language loads into content that still checks out', async (): Promise<void> => {
  const english: ReadonlyMap<string, string> = contentTextPaths(RAW_CONTENT);
  const packs: readonly LocalePack[] = await Promise.all(LOCALE_IDS.filter((locale: LocaleId): boolean => locale !== 'en').map(loadLocale));
  for (const pack of packs) {
    const id: LocaleId = pack.id;
    assert.ok(pack.content.size > 0, id);
    const content: Content = loadContent(pack.content);
    assert.equal(content.skills.size, loadContent().skills.size);
    for (const [path, entry] of pack.content) {
      if (english.get(path) !== entry.source) continue;
      assert.deepEqual(placeholders(entry.text), placeholders(entry.source), `${id} ${path}`);
    }
    for (const [source, entry] of pack.ui) assert.ok(uiEntryFits(entry, source), `${id} ${source}`);
  }
});

void test('switching language leaves the page only once the choice is stored', (): void => {
  let left: number = 0;
  const leave = (): void => void (left += 1);
  const stored: LanguageSwitch = languageSwitch('en', memoryStore(), leave);
  assert.equal(stored.choose('ko'), true);
  assert.equal(left, 1);
  const refused: LanguageSwitch = languageSwitch('en', memoryStore(false), leave);
  assert.equal(refused.choose('ko'), false);
  assert.equal(left, 1);
});

void test('starting a language sets its interface text and the page language', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore();
  chooseLocale(store, 'ko');
  const root: { lang: string } = { lang: 'en' };
  const pack: LocalePack = await startLocale(store, [], root);
  assert.equal(root.lang, 'ko');
  assert.equal(t('Back'), pack.ui.get('Back'));
  await startLocale(memoryStore(), ['en-US'], root);
  assert.equal(root.lang, 'en');
  assert.equal(t('Back'), 'Back');
});
