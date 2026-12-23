import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TOUCH_ARRIVAL } from '../mobile/touch-arrival.ts';

const css: string = readFileSync(new URL('../mobile/touch-sheet.css', import.meta.url), 'utf8');

void test('the phone lights a new skill button after the skill tree has faded', (): void => {
  assert.ok(css.includes(`.tc-btn.${TOUCH_ARRIVAL.className} {`));
  assert.match(css, /animation: tc-learned [^;]+ var\(--spring-smooth-ms\);/);
});

void test('a button that is new itself still rises before it glows', (): void => {
  assert.ok(css.includes(`.tc-btn.arriving.${TOUCH_ARRIVAL.className}:not([data-hud-part]) {`));
});
