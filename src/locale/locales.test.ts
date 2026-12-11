import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOCALE_IDS, LOCALES, pickLocale, readLocaleId } from './locales.ts';

void test('a saved choice wins over the browser languages', (): void => {
  assert.equal(pickLocale('en', ['ko-KR']), 'en');
  assert.equal(pickLocale('ko', ['en-US']), 'ko');
});

void test('with no saved choice the first browser language the game has is used', (): void => {
  assert.equal(pickLocale(null, ['nl-NL', 'ko-KR', 'en']), 'ko');
  assert.equal(pickLocale(null, ['pt-BR']), 'pt');
  assert.equal(pickLocale(null, ['zh-Hans-CN']), 'zh');
  assert.equal(pickLocale(null, ['nl-NL']), 'en');
  assert.equal(pickLocale('xx', []), 'en');
});

void test('language tags read by their primary part', (): void => {
  assert.equal(readLocaleId('KO_kr'), 'ko');
  assert.equal(readLocaleId(' en-GB '), 'en');
  assert.equal(readLocaleId('nl'), null);
  assert.equal(readLocaleId(null), null);
});

void test('every locale is listed once by its own name', (): void => {
  assert.deepEqual(LOCALES.map((locale): string => locale.id), [...LOCALE_IDS]);
  assert.equal(LOCALES[0]?.id, 'en');
});
