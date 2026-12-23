import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const PORTRAIT: string = '@media (max-width: 860px) and (orientation: portrait)';

function read(name: string): string {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
}

function portrait(css: string): string {
  return css
    .split(PORTRAIT)
    .slice(1)
    .map((part: string): string => part.slice(0, part.indexOf('\n}\n')))
    .join('\n');
}

function rule(css: string, selector: string): string {
  const at: number = css.indexOf(`\n  ${selector} {`);
  assert.ok(at >= 0, selector);
  return css.slice(at, css.indexOf('}', at));
}

void test('on a phone the hero keeps a fixed share of the screen and Continue sits in a row of its own under the panels', (): void => {
  const css: string = portrait(read('lobby-screen.css'));
  assert.match(css, /grid-template-rows: \d+% minmax\(0, 1fr\) auto;/);
  assert.match(css, /'stage'\s+'sheet'\s+'dock'/);
});

void test('on a phone the panels share one scroller, and no panel inside it can be squeezed or scroll by itself', (): void => {
  const css: string = portrait(read('lobby-screen.css'));
  const column: string = rule(css, '.lobby-column');
  assert.match(column, /overflow-y: auto;/);
  assert.match(column, /touch-action: pan-y;/);
  assert.match(column, /grid-auto-rows: max-content;/);
  assert.match(rule(css, '.lobby-side'), /overflow: visible;/);
});

void test('setting out moves the panels aside on a compositor-only path and leaves the button lit until the storm covers it', (): void => {
  const css: string = read('lobby-leave.css');
  assert.doesNotMatch(css, /^\s+(filter|width|height|margin|left|top|right|bottom):/m);
  assert.match(css, /\.lobby-screen\.leaving \.lobby-primary \{[^}]*opacity: 1;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(read('lobby-screen.ts'), /leavingClass, shown && onward/);
});

void test('no other lobby stylesheet lays the phone screen out again', (): void => {
  for (const name of ['hero-choice.css', 'character-creator.css']) assert.doesNotMatch(portrait(read(name)), /grid-template-(areas|rows)/, name);
});

void test('the creator never gives the side panel a scroller of its own, which would swallow a finger drag', (): void => {
  assert.doesNotMatch(read('character-creator.css'), /overflow-y|overscroll-behavior/);
});

void test('on a phone held sideways Continue stands under the panels, so it never lies over the hero beside them', (): void => {
  for (const name of ['lobby-screen.css', 'character-creator.css']) assert.match(read(name), /'sheet stage'\s+'dock stage'/, name);
  assert.doesNotMatch(read('character-creator.css'), /'sheet dock'/);
});
