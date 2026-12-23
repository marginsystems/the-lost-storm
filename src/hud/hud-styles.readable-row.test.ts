import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./hud-cluster.css', import.meta.url), 'utf8');

function pixels(selector: string, property: string): number {
  const rule: string = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector) ?? '';
  return Number(new RegExp(`(?:^|\\s)${property}: ([\\d.]+)px`).exec(rule)?.[1] ?? Number.NaN);
}

void test('the words under the skill bar and the keys on it are large enough to read on a wide window', (): void => {
  assert.ok(pixels('.hud-menu .menu-name', 'font-size') >= 12);
  assert.ok(pixels('.hud-menu .menu-key', 'font-size') >= 11);
  assert.ok(pixels('.hud-cluster .slot-key', 'font-size') >= 12);
});

void test('the buttons under the skill bar are 28 to 32 px high', (): void => {
  const height: number = pixels('.hud-menu .hud-menu-btn', 'height');
  assert.ok(height >= 28 && height <= 32);
});
