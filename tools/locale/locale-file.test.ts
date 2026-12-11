import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { UiEntry } from '../../sim/text/translate.ts';
import { coverage, keyTable, mergeTranslations, pseudoLocale, pseudoText, readLocaleFile, uiKeys, writeLocaleFile } from './locale-file.ts';
import type { Coverage, LocaleFile, MergeResult, UiKey } from './locale-file.ts';

const SOURCE: string = [
  "label.textContent = t('Inventory');",
  'hint.textContent = t("Level {level}", { level });',
  "const LABEL = key('Skill Tree');",
  "count.textContent = tn('{count} item', '{count} items', n);",
  "line.textContent = t(`Gold`);",
  "other.textContent = t(name);",
  "quote.textContent = t('Don\\'t move');",
  "dynamic.textContent = t(`Level ${n}`);",
].join('\n');

const ENGLISH: ReadonlyMap<string, string> = new Map<string, string>([
  ['skills/cleave/name', 'Cleave'],
  ['zones/gate/exits/down/lockedHint', ''],
  ['npcs/guide/lines/0/text', 'Hello, {name}.'],
]);

function file(): LocaleFile {
  const value: unknown = JSON.parse(
    '{"id":"de","name":"Deutsch","ui":{"Inventory":"Inventar","Old":"Alt"},"content":{"skills/cleave/name":["Cleave","Spalten"],"npcs/guide/lines/0/text":["Hi, {name}.","Hallo, {name}."]}}',
  );
  const read: LocaleFile | null = readLocaleFile(value);
  assert.ok(read !== null);
  return read;
}

void test('UI keys are read from literal t, key and tn calls only', (): void => {
  assert.deepEqual(uiKeys(SOURCE).map((found: UiKey): string => found.key).toSorted(), ['Don\'t move', 'Gold', 'Inventory', 'Level {level}', 'Skill Tree', '{count} items']);
  assert.equal(keyTable([SOURCE]).get('{count} items')?.one, '{count} item');
});

void test('coverage counts missing, stale and unused text', (): void => {
  const found: Coverage = coverage(file(), ENGLISH, keyTable([SOURCE]));
  assert.equal(found.contentOk, 1);
  assert.deepEqual(found.contentStale, ['npcs/guide/lines/0/text']);
  assert.deepEqual(found.contentMissing, []);
  assert.deepEqual(found.uiUnused, ['Old']);
  assert.equal(found.uiOk, 1);
  assert.equal(found.uiMissing.length, 5);
});

void test('a merge pairs each text with its English and refuses broken placeholders', (): void => {
  const result: MergeResult = mergeTranslations(file(), ENGLISH, keyTable([SOURCE]), {
    content: new Map<string, string>([['npcs/guide/lines/0/text', 'Hallo, {name}.'], ['skills/missing/name', 'X']]),
    ui: new Map<string, UiEntry>([['Level {level}', 'Stufe {lvl}'], ['Gold', ''], ['{count} items', { one: '{count} Gegenstand', other: '{count} Gegenstände' }]]),
  });
  assert.deepEqual(result.rejected, ['skills/missing/name', 'Level {level}', 'Gold']);
  assert.deepEqual(result.file.content.get('npcs/guide/lines/0/text'), ['Hello, {name}.', 'Hallo, {name}.']);
  assert.deepEqual(result.file.ui.get('{count} items'), { one: '{count} Gegenstand', other: '{count} Gegenstände' });
});

void test('a written file reads back the same, one entry per line', (): void => {
  const text: string = writeLocaleFile(file());
  assert.deepEqual(readLocaleFile(JSON.parse(text)), file());
  assert.ok(text.includes('\n  "Inventory": "Inventar",\n'));
  assert.ok(text.includes('\n  "skills/cleave/name": ["Cleave", "Spalten"],\n'));
});

void test('pseudo text is marked, longer and keeps its placeholders', (): void => {
  const text: string = pseudoText('Hello, {name}.');
  assert.ok(text.startsWith('⟦') && text.endsWith('⟧'));
  assert.ok(text.includes('{name}'));
  assert.ok(text.length > 'Hello, {name}.'.length * 1.3);
  const pseudo: LocaleFile = pseudoLocale('ko', ENGLISH, keyTable([SOURCE]));
  assert.equal(pseudo.content.size, 3);
  assert.ok(pseudo.ui.has('{count} items'));
});
