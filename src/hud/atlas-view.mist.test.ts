import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./atlas.css', import.meta.url), 'utf8');

function ruleOf(selector: string): string {
  return css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector) ?? '';
}

void test('the mist over unexplored land is the colour of the sea, so the chart has no edge on a wide window', (): void => {
  const mist: string = ruleOf('.atlas-chart .atlas-fog');
  assert.match(mist, /fill: var\(--atlas-sea\);/);
  assert.match(ruleOf('.atlas-chart .atlas-sea'), /fill: var\(--atlas-sea\);/);
  assert.match(css, /\.atlas \{[^}]*background: var\(--atlas-sea\);/);
});

void test('land the hero has not seen shows through the mist as a shape', (): void => {
  const thickness: number = Number(/fill-opacity: ([\d.]+)/.exec(ruleOf('.atlas-chart .atlas-fog'))?.[1] ?? Number.NaN);
  assert.ok(thickness > 0.5 && thickness < 0.8);
});
