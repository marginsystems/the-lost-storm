import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const COMPACT: string = '@media (max-width: 900px), (max-aspect-ratio: 5/4), (max-height: 560px)';
const PORTRAIT: string = '@media (max-width: 700px) and (orientation: portrait), (max-aspect-ratio: 2/3)';

function read(name: string): string {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
}

function mediaRules(css: string, media: string = PORTRAIT): string {
  return css
    .split(media)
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
  const css: string = mediaRules(read('lobby-screen.css'));
  assert.match(css, /grid-template-rows: \d+% minmax\(0, 1fr\) auto;/);
  assert.match(css, /'stage'\s+'sheet'\s+'dock'/);
});

void test('on a phone the panels share one scroller, and no panel inside it can be squeezed or scroll by itself', (): void => {
  const css: string = mediaRules(read('lobby-screen.css'), COMPACT);
  const column: string = rule(css, '.lobby-column');
  assert.match(column, /overflow-y: auto;/);
  assert.match(column, /touch-action: pan-y;/);
  assert.match(column, /grid-auto-rows: max-content;/);
  assert.match(css, /\.lobby-side,\s+\.lobby-column > \.lobby-ladder \{[^}]*overflow: visible;/);
});

void test('the cards hang from one height on every screen, so nothing that opens or closes under them can move them', (): void => {
  const css: string = read('lobby-screen.css');
  const column: string = css.slice(css.indexOf('\n.lobby-side {'));
  const wide: string = column.slice(0, column.indexOf('}'));
  assert.match(wide, /align-self: start;\s+margin-top: var\(--lobby-top\);/);
  assert.match(wide, /max-height: calc\(100% - var\(--lobby-top\)\);/);
  assert.match(mediaRules(css, COMPACT), /--lobby-top: 0px;/);
});

void test('a new card makes room by a glide of the rows under it and only then shows its name', (): void => {
  const css: string = read('lobby-screen.css');
  assert.match(css, /\.row-gliding \{\s+animation: row-glide var\(--spring-smooth-ms\) var\(--spring-smooth\);/);
  assert.match(css, /translate: 0 var\(--row-from, 0px\);/);
  assert.match(css, /\.strip-card\.arriving \{\s+animation: strip-arrive [^;]*calc\(var\(--spring-snappy-ms\) \* 0\.5\) backwards;/);
});

void test('on every screen the sheet leaves the name, the level and who woke to the lit card above it', (): void => {
  const css: string = read('lobby-screen.css');
  const everywhere: string = css.slice(0, css.indexOf('@media'));
  assert.match(everywhere, /\[data-state='known'\] \.lobby-hero-box\[data-kind='fixed'\] \{\s+display: none;/);
  assert.match(everywhere, /\n\.lobby-name \{[^}]*clip-path: inset\(50%\);/);
  assert.equal(css.split('.lobby-name').length, 2);
  assert.doesNotMatch(css, /lobby-level|lobby-xp/);
});

void test('the ladder, dock and gestures reserve separate space outside the camera frame', (): void => {
  const layout: string = read('lobby-screen.css');
  assert.match(layout, /'sheet stage ladder'\s+'dock stage ladder'/);
  assert.match(read('lobby-ladder.css'), /\.lobby-ladder \{[^}]*max-height:[^}]*overflow: hidden auto;/);
  const css: string = read('lobby-emotes.css');
  assert.match(css, /\.lobby-view \{[^}]*grid-area: stage;[^}]*grid-template-rows: minmax\(0, 1fr\) auto;/);
  assert.doesNotMatch(css, /grid-area: ladder;/);
});

void test('on a phone the numbers of the sheet stand in two columns', (): void => {
  const phone: string = mediaRules(read('lobby-screen.css'), COMPACT);
  assert.match(phone, /\[data-state='known'\] \.lobby-stats \{\s+grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.doesNotMatch(phone, /data-state='fresh'/);
});

void test('setting out moves the panels aside on a compositor-only path and leaves the button lit until the storm covers it', (): void => {
  const css: string = read('lobby-leave.css');
  assert.doesNotMatch(css, /^\s+(filter|width|height|margin|left|top|right|bottom):/m);
  assert.match(css, /\.lobby-screen\.leaving \.lobby-primary \{[^}]*opacity: 1;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(read('lobby-screen.ts'), /leavingClass, shown && onward/);
});

void test('the ladder fades out beside the creator on a wide window and is only taken out of the page where it would lie under the panels', (): void => {
  assert.doesNotMatch(read('character-creator.css'), /lobby-ladder/);
  const css: string = read('lobby-glide.css');
  const wide: string = css.slice(0, css.indexOf('@media'));
  assert.match(wide, /\.lobby-screen\.shown\[data-hero='creator'\] \.lobby-ladder \{[^}]*opacity: 0;[^}]*visibility: hidden;/);
  assert.doesNotMatch(wide, /display: none/);
});

void test('setting out leaves the creator on the panel while the storm closes over it, and the next showing starts clean', (): void => {
  const source: string = read('lobby-screen.ts');
  const from: number = source.indexOf('hide(onward: boolean = false): void {');
  assert.ok(from >= 0);
  assert.doesNotMatch(source.slice(from, source.indexOf('\n    },', from)), /clearCreator/);
  assert.match(source, /if \(spent\) clearCreator\(\);/);
});

function side(text: string): string | undefined {
  const sides: readonly string[] = text.trim().split(/\s+/);
  return sides[1] ?? sides[0];
}

void test('the text of the character cards, of the panel under them and of the ladder starts on one line', (): void => {
  const paddings: string[] = [];
  for (const name of ['lobby-screen.css', 'lobby-ladder.css', 'character-creator.css']) {
    for (const found of read(name).matchAll(/(?:\.lobby-sheet|\.strip-card|\.lobby-ladder\.offline)(?:\[[^\]]*\])? \{([^}]*)\}/g)) {
      const padding: RegExpExecArray | null = /padding: ([^;]+);/.exec(found[1] ?? '');
      if (padding?.[1] !== undefined) paddings.push(side(padding[1]) ?? '');
    }
  }
  assert.ok(paddings.length >= 6);
  assert.deepEqual([...new Set(paddings)], ['14px']);
});

void test('the rows only one body has fold open and shut, and no control in the creator is outlined', (): void => {
  const css: string = read('character-creator.css');
  assert.match(css, /\.creator-fold \{[^}]*grid-template-rows: 0fr;[^}]*visibility: hidden;[^}]*grid-template-rows var\(--spring-smooth-ms\)/);
  assert.match(css, /\.creator-fold\.open \{[^}]*grid-template-rows: 1fr;/);
  assert.doesNotMatch(css, /border: [1-9]|outline: [1-9]|border-color/);
  assert.doesNotMatch(read('character-creator.ts'), /(?:mageLooks|beards|failed)\.hidden/);
});

void test('no other lobby stylesheet lays the phone screen out again', (): void => {
  for (const name of ['hero-choice.css', 'character-creator.css']) assert.doesNotMatch(mediaRules(read(name)), /grid-template-(areas|rows)/, name);
});

void test('the creator never gives the side panel a scroller of its own, which would swallow a finger drag', (): void => {
  assert.doesNotMatch(read('character-creator.css'), /overflow-y|overscroll-behavior/);
});

void test('on a phone held sideways Continue stands under the panels, so it never lies over the hero beside them', (): void => {
  assert.match(mediaRules(read('lobby-screen.css'), COMPACT), /'sheet stage'\s+'dock stage'/);
  assert.doesNotMatch(read('character-creator.css'), /grid-template-areas:/);
  assert.match(mediaRules(read('lobby-glide.css'), COMPACT), /\.lobby-ladder \{\s+display: none;/);
});
