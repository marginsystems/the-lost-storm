import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/hints.json' with { type: 'json' };
import { hintLine, hintSources, parseHints } from '../../sim/content/hints.ts';
import type { HintDef, HintSegment, HintsDef } from '../../sim/content/hints.ts';
import { setUiText } from '../../sim/text/translate.ts';
import { loadLocale } from '../locale/load-locale.ts';
import { uiEntryFits } from '../locale/locale-pack.ts';
import type { LocalePack } from '../locale/locale-pack.ts';
import { LOCALE_IDS } from '../locale/locales.ts';
import type { LocaleId } from '../locale/locales.ts';

const DEFS: HintsDef = parseHints(raw);
const LANGUAGES: readonly LocaleId[] = LOCALE_IDS.filter((locale: LocaleId): boolean => locale !== 'en');

function hintNamed(id: string): HintDef {
  const found: HintDef | undefined = DEFS.hints.find((hint: HintDef): boolean => hint.id === id);
  if (found === undefined) throw new Error(`no hint ${id}`);
  return found;
}

function keyNames(segments: readonly HintSegment[]): string[] {
  return segments.flatMap((segment: HintSegment): string[] => (segment.type === 'key' ? [segment.name] : []));
}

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

void test('a tip is drawn in the chosen language and keeps its key chip', async (): Promise<void> => {
  const flask: HintDef = hintNamed('low_life');
  const packs: readonly LocalePack[] = await PACKS;
  for (const touch of [false, true]) {
    const english: HintSegment[] = hintLine(flask, touch);
    for (const pack of packs) {
      setUiText(pack.ui, pack.id);
      try {
        const drawn: HintSegment[] = hintLine(flask, touch);
        assert.deepEqual(keyNames(drawn), ['flask'], `${pack.id} touch ${touch}`);
        assert.notDeepEqual(drawn, english, `${pack.id} touch ${touch}`);
      } finally {
        setUiText(new Map(), 'en');
      }
    }
  }
});
