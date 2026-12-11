import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { listText, setUiText } from './translate.ts';

afterEach((): void => {
  setUiText(new Map(), 'en');
});

void test('English lists keep the plain comma and or joins', (): void => {
  assert.equal(listText(['Fire', 'Frost', 'Storm']), 'Fire, Frost, Storm');
  assert.equal(listText(['Cleave', 'Slam', 'Rend'], 'or'), 'Cleave or Slam or Rend');
  assert.equal(listText(['Alone']), 'Alone');
  assert.equal(listText([]), '');
});

void test('another language formats lists with its own words and separators', (): void => {
  setUiText(new Map(), 'de');
  assert.equal(listText(['A', 'B', 'C']), 'A, B und C');
  assert.equal(listText(['A', 'B'], 'or'), 'A oder B');
  setUiText(new Map(), 'ja');
  assert.equal(listText(['A', 'B'], 'or'), 'AまたはB');
});
