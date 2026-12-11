import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLocalePack, readUiText, uiEntryFits } from './locale-pack.ts';
import type { UiText } from '../../sim/text/translate.ts';

void test('a UI entry is a string or a set of plural forms with an other form', (): void => {
  const ui: UiText = readUiText({
    Back: 'Назад',
    '{count} items': { one: '{count} предмет', few: '{count} предмета', many: '{count} предметов', other: '{count} предмета', bogus: 'x' },
    Empty: '',
    'No other form': { one: 'x' },
    Number: 4,
  });
  assert.equal(ui.get('Back'), 'Назад');
  assert.deepEqual(ui.get('{count} items'), { one: '{count} предмет', few: '{count} предмета', many: '{count} предметов', other: '{count} предмета' });
  assert.equal(ui.has('Empty'), false);
  assert.equal(ui.has('No other form'), false);
  assert.equal(ui.has('Number'), false);
});

void test('a pack that is not an object is English', (): void => {
  assert.equal(readLocalePack('ko', null).id, 'en');
  assert.equal(readLocalePack('ko', { ui: { Back: '뒤로' } }).ui.get('Back'), '뒤로');
});

void test('every plural form keeps the English placeholders, and only the other form must show the count', (): void => {
  assert.equal(uiEntryFits('Stufe {level}', 'Level {level}'), true);
  assert.equal(uiEntryFits('Stufe', 'Level {level}'), false);
  assert.equal(uiEntryFits({ one: 'ein Gegenstand von {name}', other: '{count} Gegenstände von {name}' }, '{count} items from {name}'), true);
  assert.equal(uiEntryFits({ one: 'Gegenstand', other: 'Gegenstände' }, '{count} items'), false);
  assert.equal(uiEntryFits({ one: '{count} Gegenstand', other: '{count} Gegenstände' }, '{count} items from {name}'), false);
  assert.equal(uiEntryFits({ one: '{count} {extra}', other: '{count}' }, '{count} items'), false);
});
