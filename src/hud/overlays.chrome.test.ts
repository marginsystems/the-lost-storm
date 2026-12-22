import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OVERLAY_BODY } from './overlays.ts';

const css: string = readFileSync(new URL('./panels.css', import.meta.url), 'utf8');

function ruleFor(state: string): string {
  const start: number = css.indexOf(`body[data-overlay-full='${state}'] .hud-banners`);
  assert.ok(start >= 0, `no rule for the chrome while a full overlay is ${state}`);
  return css.slice(css.indexOf('{', start), css.indexOf('}', start));
}

void test('the chrome lets its filter go once it has come back, so no layer keeps a surface of its own in play', (): void => {
  const rule: string = ruleFor(OVERLAY_BODY.off);
  assert.match(rule, /animation: overlay-chrome-return /);
  assert.doesNotMatch(rule, /\b(both|forwards)\b/);
  assert.doesNotMatch(rule, /filter:/);
});

void test('the chrome keeps its own stacking after it has come back, so a raised loot label stays under the panels', (): void => {
  assert.match(ruleFor(OVERLAY_BODY.off), /isolation: isolate;/);
});

void test('the chrome stays hidden for as long as a full overlay is open', (): void => {
  assert.match(ruleFor(OVERLAY_BODY.on), /animation: overlay-chrome-yield [^;]*\bboth;/);
});
