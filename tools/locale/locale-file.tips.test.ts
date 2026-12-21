import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UiEntry } from '../../sim/text/translate.ts';
import { mergeTranslations, pseudoText } from './locale-file.ts';
import type { LocaleFile, MergeResult, UiKey } from './locale-file.ts';

const TIP: string = 'Press {slot_6} to roll';

void test('a tip translation that loses its key is refused, and pseudo text keeps the key whole', (): void => {
  const empty: LocaleFile = { id: 'de', name: 'Deutsch', credit: null, content: new Map<string, readonly [string, string]>(), ui: new Map<string, UiEntry>() };
  const keys: ReadonlyMap<string, UiKey> = new Map<string, UiKey>([[TIP, { key: TIP, one: null }]]);
  const merged = (text: string): MergeResult => mergeTranslations(empty, new Map<string, string>(), keys, { content: new Map<string, string>(), ui: new Map<string, UiEntry>([[TIP, text]]) });
  assert.deepEqual(merged('Zum Rollen drücken').rejected, [TIP]);
  assert.deepEqual(merged('Drücke {slot_6}, um zu rollen').rejected, []);
  assert.ok(pseudoText(TIP).includes('{slot_6}'));
});
