import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PAINT_FADES } from './paint-fades.ts';
import { PAINT_REHEARSAL } from './paint-rehearsal.ts';

const css: string = readFileSync(new URL('./paint-fades.css', import.meta.url), 'utf8');
const strip: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');
const FAINTEST_SEEN = 0.05;

function ruleOf(selector: string, sheet: string = css): string {
  const start: number = sheet.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} has no rule`);
  return sheet.slice(start, sheet.indexOf('}', start));
}

function pixels(rule: string, property: string): number {
  const found: RegExpExecArray | null = new RegExp(`\\n  ${property}: (\\d+)px;`).exec(rule);
  assert.ok(found !== null, `${property} is not set in pixels`);
  return Number(found[1]);
}

function alphasOf(rule: string): readonly number[] {
  return [...rule.matchAll(/rgba\([^)]*, ([\d.]+)\)/g)].map((found: RegExpExecArray): number => Number(found[1]));
}

void test('every manner a fading sample names has a rule, so no sample silently draws like its neighbour', (): void => {
  const manners: ReadonlySet<string> = new Set([...PAINT_FADES.grouped, ...PAINT_FADES.alone, ...PAINT_FADES.rising].flatMap((shape: string): readonly string[] => shape.split(' ')));
  for (const manner of manners) assert.ok(css.includes(`.fade.${manner} `), `${manner} changes nothing`);
});

void test('a filtered sample stands outside the fading group, because the group would draw the filter another way', (): void => {
  assert.ok(PAINT_FADES.grouped.every((shape: string): boolean => !shape.includes('dull')));
  assert.ok(PAINT_FADES.alone.every((shape: string): boolean => shape.includes('dull')));
});

void test('the samples lie over the loading cover too faint to be seen', (): void => {
  const group: RegExpExecArray | null = /opacity: ([\d.]+);/.exec(ruleOf('.rehearsal-fades.grouped'));
  assert.ok(group !== null && Number(group[1]) <= FAINTEST_SEEN);
  for (const selector of ['.fade.dull .fade-paint', '.fade.bar', '.fade.bar .fade-paint']) {
    const alphas: readonly number[] = alphasOf(ruleOf(selector));
    assert.ok(alphas.length > 0 && alphas.every((alpha: number): boolean => alpha <= FAINTEST_SEEN), `${selector} can be seen`);
  }
});

void test('the scrolling sample has further to scroll than the rehearsal rolls it', (): void => {
  const height: RegExpExecArray | null = /height: (\d+)px;/.exec(ruleOf('.fade.scroll .fade-paint'));
  assert.ok(height !== null && Number(height[1]) > PAINT_FADES.scroll * PAINT_REHEARSAL.turns);
});

void test('the rising bar is still fading when it reaches full strength, which is when the browser joins its layers in the way the experience bar needs', (): void => {
  assert.match(ruleOf('.rehearsal-fades.rising'), /animation: fade-rise [^;]* infinite alternate;/);
  const rise: string = css.slice(css.indexOf('@keyframes fade-rise {'), css.indexOf('.fade {'));
  assert.match(rise, /from \{\s*opacity: 0\.\d+;/);
  assert.match(rise, /\d+%,\s*to \{\s*opacity: 1;/);
});

void test('the rising bar stands inside the strip over the cover, because a sample cut off by it is never drawn', (): void => {
  const holder: string = ruleOf('.paint-rehearsal-over', strip);
  const tray: string = ruleOf('.rehearsal-fades.rising');
  const bar: string = ruleOf('.fade.bar');
  assert.ok(pixels(ruleOf('.rehearsal-fades'), 'left') + pixels(bar, 'width') <= pixels(holder, 'width'));
  assert.ok(pixels(tray, 'top') + pixels(bar, 'height') <= pixels(holder, 'height'));
});
