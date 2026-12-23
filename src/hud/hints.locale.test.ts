import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/hints.json' with { type: 'json' };
import { hintSources, parseHints } from '../../sim/content/hints.ts';
import type { HintsDef } from '../../sim/content/hints.ts';
import { loadLocale } from '../locale/load-locale.ts';
import { uiEntryFits } from '../locale/locale-pack.ts';
import type { LocalePack } from '../locale/locale-pack.ts';
import { LOCALE_IDS } from '../locale/locales.ts';
import type { LocaleId } from '../locale/locales.ts';

const DEFS: HintsDef = parseHints(raw);
const LANGUAGES: readonly LocaleId[] = LOCALE_IDS.filter((locale: LocaleId): boolean => locale !== 'en');

const PACKS: Promise<readonly LocalePack[]> = Promise.all(LANGUAGES.map((locale: LocaleId): Promise<LocalePack> => loadLocale(locale)));

void test('every tip has a translation in every language pack', async (): Promise<void> => {
  for (const pack of await PACKS) {
    for (const source of hintSources(DEFS)) {
      const entry = pack.ui.get(source);
      assert.ok(entry !== undefined, `${pack.id}: ${source}`);
      assert.ok(uiEntryFits(entry, source), `${pack.id}: ${source}`);
    }
  }
});
