import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FIRST_FRAME, inlineFirstFrame, paintBeforeSheets, sheetTag, tokensFor } from './first-frame.ts';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const PLAY: string = read('play/index.html');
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
  assert.equal(named[FIRST_FRAME.sheets.length], FIRST_FRAME.soft);
  for (const mark of [FIRST_FRAME.page, FIRST_FRAME.after, sheetTag(FIRST_FRAME.soft), ...FIRST_FRAME.sheets.map(sheetTag)]) assert.equal(PLAY.split(mark).length, 2, mark);
  assert.ok(PLAY.indexOf(FIRST_FRAME.page) < PLAY.indexOf(FIRST_FRAME.after));
});

void test('the built page carries the first frame styles in itself, in their own order', (): void => {
  const page: string = inlineFirstFrame(PLAY, (path: string): string => (path === FIRST_FRAME.tokens ? ':root {\n}\n' : `.from { content: '${path} $& $1'; }\n`));
  const places: readonly number[] = FIRST_FRAME.sheets.map((path: string): number => page.indexOf(`.from { content: '${path} $& $1'; }`));
  assert.ok(places.every((at: number): boolean => at > 0));
  assert.deepEqual(places, places.toSorted((a: number, b: number): number => a - b));
  for (const path of FIRST_FRAME.sheets) assert.ok(!page.includes(sheetTag(path)));
  assert.ok(Math.max(...places) < page.indexOf(sheetTag('src/app.css')));
  const soft: number = page.indexOf(`.from { content: '${FIRST_FRAME.soft} $& $1'; }`);
  assert.ok(!page.includes(sheetTag(FIRST_FRAME.soft)));
  assert.ok(page.indexOf(FIRST_FRAME.page) < soft && soft < page.indexOf(FIRST_FRAME.after), 'the sharper stand-in follows the gate, so it never holds up the first paint');
});

void test('the first frame brings exactly the shared tokens it uses, and an unknown one stops the build', (): void => {
  const tokens: string = ':root {\n  --slow: 520ms;\n  --fast: 260ms;\n}\n\n:root:lang(ja) {\n  --slow: 1ms;\n}\n';
  assert.equal(tokensFor('.a { --own: 2px; left: var(--own); transition: opacity var(--slow) var(--slow); }', tokens), ':root {\n  --slow: 520ms;\n}\n');
  assert.throws((): string => tokensFor('.a { left: var(--lost); }', tokens), /--lost/);
  assert.ok(inlineFirstFrame(PLAY, read).includes('--spring-smooth-ms: 520ms;'));
});

void test('the fade that opens the page is the same one before and after the big stylesheet lands, so it never starts again', (): void => {
  const fade: RegExp = /(?:^|\n)body \{\n {2}animation: ([^;]+);\n\}/;
  const early: string | undefined = fade.exec(read('src/title-gate/first-frame.css'))?.[1];
  assert.ok(early !== undefined && early.startsWith('page-in '));
  assert.equal(fade.exec(read('src/title-motion.css'))?.[1], early);
  const shared: string = read('src/tokens.css');
  const later: string = read('src/hud/hud.css');
  for (const line of tokensFor(`.a { ${early}; }`, shared).split('\n').slice(1, -2)) assert.ok(later.includes(line), line);
});

void test('the gate is drawn before the big stylesheet, which is asked for before anything else', (): void => {
  const page: string = paintBeforeSheets(BUILT);
  const order: readonly number[] = ['</style>', FIRST_FRAME.expect, '<link rel="preload" as="style" crossorigin href="/assets/play.css">', 'a.woff2', 'wide.webp', 'play.js', 'skills.js', '</head>', 'id="title-gate"', '<link rel="stylesheet" crossorigin href="/assets/play.css"><script> </script>', 'class="title-card"'].map((mark: string): number => page.indexOf(mark));
  assert.ok(order.every((at: number): boolean => at >= 0));
  assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
  assert.equal(page.split('rel="stylesheet"').length, 2);
});

void test('other pages stay as they are, and a play page that lost its marks stops the build', (): void => {
  const other: string = '<head><link rel="stylesheet" href="/assets/site.css"></head><body></body>';
  assert.equal(paintBeforeSheets(other), other);
  assert.equal(inlineFirstFrame(other, (): string => ''), other);
  assert.throws((): string => paintBeforeSheets(BUILT.replace(FIRST_FRAME.after, '<div>')), /title-card/);
  assert.throws((): string => paintBeforeSheets(BUILT.replace('rel="stylesheet"', 'rel="icon"')), /no stylesheet/);
  assert.throws((): string => inlineFirstFrame(BUILT, (): string => ''), /page-transition\.css/);
});
