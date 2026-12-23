import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIRST_FRAME, inlineFirstFrame, paintBeforeSheets, sheetTag } from './first-frame.ts';

const PLAY: string = readFileSync(new URL('../play/index.html', import.meta.url), 'utf8');
const BUILT: string = [
  '<head><style>.gate{}</style>',
  '    <link rel="preload" as="font" href="/assets/a.woff2" />',
  '    <link rel="preload" as="image" href="/assets/wide.webp" />',
  '    <script type="module" crossorigin src="/assets/play.js"></script>',
  '    <link rel="modulepreload" crossorigin href="/assets/skills.js">',
  '    <link rel="stylesheet" crossorigin href="/assets/play.css">',
  '</head><body><div id="title"><div class="title-gate" id="title-gate"></div>',
  '<div class="title-card"></div></div></body>',
].join('\n');

void test('the play page names the first frame styles once, ahead of every other stylesheet', (): void => {
  const named: readonly string[] = [...PLAY.matchAll(/<link rel="stylesheet" href="\/([^"]+)" \/>/g)].map((found: RegExpMatchArray): string => found[1] ?? '');
  assert.deepEqual(named.slice(0, FIRST_FRAME.sheets.length), FIRST_FRAME.sheets);
  for (const mark of [FIRST_FRAME.page, FIRST_FRAME.after, ...FIRST_FRAME.sheets.map(sheetTag)]) assert.equal(PLAY.split(mark).length, 2, mark);
  assert.ok(PLAY.indexOf(FIRST_FRAME.page) < PLAY.indexOf(FIRST_FRAME.after));
});

void test('the built page carries the first frame styles in itself', (): void => {
  const page: string = inlineFirstFrame(PLAY, (path: string): string => `.from { content: '${path} $& $1'; }\n`);
  for (const path of FIRST_FRAME.sheets) {
    assert.ok(page.includes(`<style>\n.from { content: '${path} $& $1'; }\n</style>`));
    assert.ok(!page.includes(sheetTag(path)));
  }
  assert.ok(page.includes(sheetTag('src/app.css')));
});

void test('the gate is drawn before the big stylesheet, which is asked for before anything else', (): void => {
  const page: string = paintBeforeSheets(BUILT);
  const order: readonly number[] = ['</style>', '<link rel="preload" as="style" crossorigin href="/assets/play.css">', 'a.woff2', 'wide.webp', 'play.js', 'skills.js', '</head>', 'id="title-gate"', '<link rel="stylesheet" crossorigin href="/assets/play.css"><script> </script>', 'class="title-card"'].map((mark: string): number => page.indexOf(mark));
  assert.ok(order.every((at: number): boolean => at >= 0));
  assert.deepEqual(order, [...order].sort((a: number, b: number): number => a - b));
  assert.equal(page.split('rel="stylesheet"').length, 2);
});

void test('other pages stay as they are, and a play page that lost its marks stops the build', (): void => {
  const other: string = '<head><link rel="stylesheet" href="/assets/site.css"></head><body></body>';
  assert.equal(paintBeforeSheets(other), other);
  assert.equal(inlineFirstFrame(other, (): string => ''), other);
  assert.throws((): string => paintBeforeSheets(BUILT.replace(FIRST_FRAME.after, '<div>')), /title-card/);
  assert.throws((): string => paintBeforeSheets(BUILT.replace('rel="stylesheet"', 'rel="icon"')), /no stylesheet/);
  assert.throws((): string => inlineFirstFrame(BUILT, (): string => ''), /first-frame\.css/);
});
