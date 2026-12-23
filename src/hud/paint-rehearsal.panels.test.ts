import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PAINT_REHEARSAL } from './paint-rehearsal.ts';

const panels: string = readFileSync(new URL('./panels.css', import.meta.url), 'utf8');
const inventory: string = readFileSync(new URL('./inventory-panel.ts', import.meta.url), 'utf8');
const sheets: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');

void test('a rehearsed panel is a panel the HUD really builds', (): void => {
  for (const selector of PAINT_REHEARSAL.panels) {
    assert.ok(panels.includes(`${selector} `) || panels.includes(`${selector},`), `${selector} has no style`);
    assert.ok(inventory.includes(selector.slice(1)), `${selector} is never built`);
  }
});

void test('a rehearsed panel is a layer of its own, as it is when the player opens it', (): void => {
  assert.match(sheets, /\.rehearsal-panel \{[^}]*will-change: transform;/);
});
