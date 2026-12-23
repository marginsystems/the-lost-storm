import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PAINT_FADES } from './paint-fades.ts';
import { PAINT_REHEARSAL } from './paint-rehearsal.ts';

const css: string = readFileSync(new URL('./paint-fades.css', import.meta.url), 'utf8');
const FAINTEST_SEEN = 0.05;

function ruleOf(selector: string): string {
  const start: number = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} has no rule`);
  return css.slice(start, css.indexOf('}', start));
}

void test('every manner a fading sample names has a rule, so no sample silently draws like its neighbour', (): void => {
  const manners: ReadonlySet<string> = new Set([...PAINT_FADES.grouped, ...PAINT_FADES.alone].flatMap((shape: string): readonly string[] => shape.split(' ')));
  for (const manner of manners) assert.ok(css.includes(`.fade.${manner} `), `${manner} changes nothing`);
});

void test('a filtered sample stands outside the fading group, because the group would draw the filter another way', (): void => {
  assert.ok(PAINT_FADES.grouped.every((shape: string): boolean => !shape.includes('dull')));
  assert.ok(PAINT_FADES.alone.every((shape: string): boolean => shape.includes('dull')));
});

void test('the samples lie over the loading cover too faint to be seen', (): void => {
  const group: RegExpExecArray | null = /opacity: ([\d.]+);/.exec(ruleOf('.rehearsal-fades.grouped'));
  assert.ok(group !== null && Number(group[1]) <= FAINTEST_SEEN);
  const alphas: readonly number[] = [...ruleOf('.fade.dull .fade-paint').matchAll(/rgba\([^)]*, ([\d.]+)\)/g)].map((found: RegExpExecArray): number => Number(found[1]));
  assert.ok(alphas.length > 0 && alphas.every((alpha: number): boolean => alpha <= FAINTEST_SEEN));
});

void test('the scrolling sample has further to scroll than the rehearsal rolls it', (): void => {
  const height: RegExpExecArray | null = /height: (\d+)px;/.exec(ruleOf('.fade.scroll .fade-paint'));
  assert.ok(height !== null && Number(height[1]) > PAINT_FADES.scroll * PAINT_REHEARSAL.turns);
});
