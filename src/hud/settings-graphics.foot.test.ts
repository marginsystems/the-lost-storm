import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./display.css', import.meta.url), 'utf8');
const page: string = readFileSync(new URL('./settings-graphics.ts', import.meta.url), 'utf8');

function ruleOf(selector: string): string {
  return css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector) ?? '';
}

void test('restoring the automatic settings shares a line with the note on what is running', (): void => {
  assert.match(page, /label\('set-detail', '', foot\)/);
  assert.match(page, /'set-text-btn display-reset', foot\)/);
});

void test('on a narrow phone the note keeps a readable width and the button moves under it', (): void => {
  assert.match(ruleOf('.display-settings .display-foot'), /flex-wrap: wrap;/);
  assert.match(ruleOf('.pause .display-settings .display-foot .set-detail'), /flex: 1 1 240px;/);
});
