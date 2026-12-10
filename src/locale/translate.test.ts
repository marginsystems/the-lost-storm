import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fill, setUiText, t } from './translate.ts';

void test('text falls back to the English source', (): void => {
  setUiText(new Map<string, string>([['Back', '뒤로']]));
  assert.equal(t('Back'), '뒤로');
  assert.equal(t('Settings'), 'Settings');
  setUiText(new Map<string, string>());
  assert.equal(t('Back'), 'Back');
});

void test('placeholders are filled in the translated order', (): void => {
  setUiText(new Map<string, string>([['Level {level} {name}', '{name} 레벨 {level}']]));
  assert.equal(t('Level {level} {name}', { level: 4, name: 'Ash' }), 'Ash 레벨 4');
  setUiText(new Map<string, string>());
  assert.equal(fill('{missing} stays', {}), '{missing} stays');
});
