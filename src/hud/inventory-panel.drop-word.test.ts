import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./panels.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const from: number = css.indexOf(`\n${selector} {`);
  assert.ok(from >= 0, selector);
  return css.slice(from, css.indexOf('}', from));
}

function pixels(selector: string, property: string): number {
  return Number(new RegExp(`\\s${property}:\\s*(\\d+)px`).exec(rule(selector))?.[1] ?? Number.NaN);
}

void test('the question over a bag slot grows with a long word and never makes the bag scroll sideways', (): void => {
  const asked: string = rule('.cell-drop');
  assert.ok(asked.includes('width: max-content'));
  assert.ok(asked.includes('min-width: 100%'));
  const spill: number = Number(/max-width: calc\(100% \+ (\d+)px\)/.exec(asked)?.[1] ?? Number.NaN);
  assert.ok(spill / 2 < pixels('.hud-panel', 'padding'), String(spill));
  assert.ok(rule('.cell.arming .cell-drop').includes('translateX(-50%)'));
});
