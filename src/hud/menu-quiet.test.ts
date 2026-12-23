import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nextBanner } from './banners.ts';

const css: string = readFileSync(new URL('./menu-quiet.css', import.meta.url), 'utf8');
const sheets: string = readFileSync(new URL('./hud-styles.ts', import.meta.url), 'utf8');

function hiddenBy(state: string): readonly string[] {
  return css
    .split('}')
    .filter((rule: string): boolean => (rule.split('{')[1] ?? '').includes('opacity: 0'))
    .flatMap((rule: string): string[] => (rule.split('{')[0] ?? '').split(',\n'))
    .filter((selector: string): boolean => selector.includes(state))
    .map((selector: string): string => selector.trim().split(') ').at(-1) ?? '');
}

void test('the open menu has the screen to itself: names and prompts fade behind it, and on a phone the controls too', (): void => {
  const faded: readonly string[] = hiddenBy('.pause.open');
  for (const piece of ['.world-layer', '.hud-hint', '.tc-stick', '.tc-btn', '.tc-menu']) assert.ok(faded.includes(piece), piece);
});

void test('names over people and doors fade while the zone map is open, because the map names them', (): void => {
  assert.match(css, /minimap-overlaid\) :is\(\.npc-label, \.exit-label\) span \{\s*opacity: 0;/);
});

void test('names fade on a spring instead of vanishing', (): void => {
  assert.match(css, /\.world-layer \{\s*transition: opacity var\(--spring-smooth-ms\) var\(--spring-smooth\);/);
});

void test('an announcement made while the menu is open waits until it closes', (): void => {
  const queue = [{ title: 'Storm Bolt', subtitle: 'New skill', tone: 'quest' }] as const;
  assert.equal(nextBanner(queue, { shown: false, calm: true }), -1);
  assert.equal(nextBanner(queue, { shown: true, calm: true }), 0);
});

void test('the menu styles are part of the interface sheet', (): void => {
  assert.match(sheets, /const SHEETS[^;]*\bmenuQuietCss,/);
});
