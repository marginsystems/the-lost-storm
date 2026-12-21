import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./tree.css', import.meta.url), 'utf8');
const panel: string = readFileSync(new URL('./tree-panel.ts', import.meta.url), 'utf8');

function selectors(sheet: string): string[] {
  return sheet.split('}').map((block: string): string => (block.split('{')[0] ?? '').trim()).filter((head: string): boolean => head !== '' && !head.startsWith('@'));
}

void test('the open chart pauses the loops above the scene by a class on the overlays, which the panel sets beside chart-open', (): void => {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === '#overlays.chart-paused *');
  assert.ok(block !== undefined);
  assert.ok(block.includes('animation-play-state: paused;'), block);
  assert.ok(panel.includes("overlaysId: 'overlays'"));
  assert.ok(panel.includes("overlaysPaused: 'chart-paused'"));
  assert.ok(panel.includes('classList.toggle(CHART.overlaysPaused, open)'));
});

void test('no chart rule reaches through :has() into every descendant, which would restyle the whole page on each change beside it', (): void => {
  for (const head of selectors(css)) {
    for (const selector of head.split(',')) assert.ok(!/:has\(.*\)[^,]*\*\s*$/.test(selector.trim()), selector);
  }
});

void test('the large board skips rendering only when the chart is closed and not warming', (): void => {
  assert.match(css, /\.tree-panel:not\(\.open, \.warming\) \.tree-board-art \{\s*content-visibility: hidden;/);
});

void test('a pointer burst queues the view for the HUD frame and never paints from the input handler', (): void => {
  assert.match(panel, /render: \(\): void => \{\s*pendingView = true;\s*\}/);
  assert.match(panel, /if \(pendingView \|\| shifting \|\| redrawn\) apply\(\)/);
  assert.match(panel, /const apply = \(\): void => \{\s*pendingView = false;/);
});

void test('opening does not start icon preparation or mount SVG links on the canvas path', (): void => {
  const start: number = panel.indexOf('const opened =');
  assert.ok(start > 0);
  assert.doesNotMatch(panel.slice(start), /icons\.bake\(/);
  assert.match(panel, /treeFar\.detailed\(\) \? \[\] : builtLinks\.mount\(svg\)/);
});
