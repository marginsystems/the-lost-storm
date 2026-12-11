import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fill, key, setUiText, t, tn } from './translate.ts';
import type { UiEntry } from './translate.ts';

function use(entries: readonly (readonly [string, UiEntry])[], locale: string): void {
  setUiText(new Map<string, UiEntry>(entries), locale);
}

void test('text falls back to the English source', (): void => {
  use([['Back', '뒤로']], 'ko');
  assert.equal(t('Back'), '뒤로');
  assert.equal(t('Settings'), 'Settings');
  setUiText(new Map<string, UiEntry>());
  assert.equal(t('Back'), 'Back');
});

void test('placeholders are filled in the translated order', (): void => {
  use([['Level {level} {name}', '{name} 레벨 {level}']], 'ko');
  assert.equal(t('Level {level} {name}', { level: 4, name: 'Ash' }), 'Ash 레벨 4');
  setUiText(new Map<string, UiEntry>());
  assert.equal(fill('{missing} stays', {}), '{missing} stays');
});

void test('English counts pick one or other', (): void => {
  setUiText(new Map<string, UiEntry>());
  assert.equal(tn('{count} item', '{count} items', 1), '1 item');
  assert.equal(tn('{count} item', '{count} items', 3), '3 items');
});

void test('a language with three plural forms picks the right one', (): void => {
  use([['{count} items', { one: '{count} предмет', few: '{count} предмета', many: '{count} предметов', other: '{count} предмета' }]], 'ru');
  assert.equal(tn('{count} item', '{count} items', 1), '1 предмет');
  assert.equal(tn('{count} item', '{count} items', 3), '3 предмета');
  assert.equal(tn('{count} item', '{count} items', 7), '7 предметов');
  assert.equal(tn('{count} item', '{count} items', 21), '21 предмет');
  setUiText(new Map<string, UiEntry>());
});

void test('a plain string serves every count, and t takes the other form of a plural', (): void => {
  use([['{count} items', '{count}개'], ['Gold', { one: 'Or', other: 'Ors' }]], 'fr');
  assert.equal(tn('{count} item', '{count} items', 1), '1개');
  assert.equal(t('Gold'), 'Ors');
  setUiText(new Map<string, UiEntry>());
});

void test('a marked key is its own English text until translated', (): void => {
  const label: string = key('Inventory');
  assert.equal(label, 'Inventory');
  use([['Inventory', 'Inventar']], 'de');
  assert.equal(t(label), 'Inventar');
  setUiText(new Map<string, UiEntry>());
});
