import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nextBanner } from './banners.ts';

const css: string = readFileSync(new URL('./menu-quiet.css', import.meta.url), 'utf8');
const names: string = readFileSync(new URL('../render/world-labels.css', import.meta.url), 'utf8');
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
  for (const piece of ['.world-layer', '.hud-hint', '.hud-banners', '.hud-quests', '.hud-bottom', '.hud-globe-group', '.hud-target', '.minimap', '.tc-stick', '.tc-btn', '.tc-menu']) assert.ok(faded.includes(piece), piece);
});

void test('names over people and doors fade while the zone map is open, because the map names them', (): void => {
  assert.match(css, /minimap-overlaid\) :is\(\.npc-label, \.exit-label\) \{\s*--name-seen: 0;/);
  for (const label of ['npc-label', 'exit-label']) assert.match(names, new RegExp(`\\.${label} span \\{[^}]*opacity: var\\(--name-seen, 1\\)`));
  for (const state of ['quiet', 'locked']) assert.match(names, new RegExp(`\\.${state} span \\{\\s*opacity: calc\\([\\d.]+ \\* var\\(--name-seen, 1\\)\\)`));
});

void test('names fade on a spring instead of vanishing', (): void => {
  assert.match(css, /\.world-layer,\s*\.hud-banners \{\s*transition: opacity var\(--spring-smooth-ms\) var\(--spring-smooth\);/);
});

void test('a name that cannot stay beside its person fades and takes no clicks', (): void => {
  const labels: string = readFileSync(new URL('../render/world-labels.css', import.meta.url), 'utf8');
  assert.match(labels, /\.astray \{\s*pointer-events: none;/);
  assert.match(labels, /\.astray span \{\s*opacity: 0;/);
});

void test('an announcement made while the menu is open waits until it closes', (): void => {
  const queue = [{ title: 'Storm Bolt', subtitle: 'New skill', tone: 'quest' }] as const;
  assert.equal(nextBanner(queue, { shown: false, calm: true }), -1);
  assert.equal(nextBanner(queue, { shown: true, calm: true }), 0);
});

void test('the menu styles are part of the interface sheet', (): void => {
  assert.match(sheets, /const SHEETS[^;]*\bmenuQuietCss,/);
});

function pixels(sheet: string, selector: string, property: string): number {
  const rule: string = sheet.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector) ?? '';
  return Number(new RegExp(`\\b${property}: (\\d+)px`).exec(rule)?.[1] ?? Number.NaN);
}

void test('the first line of the world map legend starts below its close button', (): void => {
  const atlas: string = readFileSync(new URL('./atlas.css', import.meta.url), 'utf8');
  const panels: string = readFileSync(new URL('./panels.css', import.meta.url), 'utf8');
  const closeEnds: number = pixels(panels, '.atlas > .panel-close', 'top') + pixels(panels, '.panel-close', 'height');
  assert.ok(pixels(atlas, '.atlas-legend', 'top') >= closeEnds + 4);
});
