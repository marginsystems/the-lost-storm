import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PAINT_SWATCHES } from './paint-swatches.ts';

const css: string = readFileSync(new URL('./paint-swatches.css', import.meta.url), 'utf8');

function rulesFor(name: string): string {
  return css
    .split('}')
    .filter((rule: string): boolean => rule.split('{')[0]?.includes(`.${name}`) === true)
    .join('}');
}

void test('every swatch paints something of its own', (): void => {
  const { flat, curved, busy } = PAINT_SWATCHES;
  const names: readonly string[] = [...flat, ...[...curved, ...busy].map(({ name }: { readonly name: string }): string => name)];
  for (const name of names) assert.match(rulesFor(name), /background|box-shadow|animation|stroke|text-shadow/, `${name} paints nothing`);
});

void test('the busy swatches repaint on every frame, because the browser draws a repaint with a program of its own', (): void => {
  for (const { name } of PAINT_SWATCHES.busy) {
    const motion: string | undefined = /animation: (swatch-[a-z]+) [^;]*\binfinite\b/.exec(rulesFor(name))?.[1];
    assert.ok(motion !== undefined, `${name} stands still`);
    const frames: string = css.slice(css.indexOf(`@keyframes ${motion} {`));
    assert.match(frames.slice(0, frames.indexOf('\n}')), /background-color|box-shadow|width|stroke/);
  }
});

void test('a swatch that repaints is a layer of its own, and the still ones share the layer of their sheet so their programs build side by side', (): void => {
  const sheets: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');
  assert.match(css, /\.rehearsal-swatches:is\(\.busy, \.alone\) \.swatch \{[^}]*will-change: transform;/);
  assert.doesNotMatch(css, /\n\.swatch \{[^}]*will-change/);
  assert.match(sheets, /\.rehearsal-sheet \{[^}]*will-change: transform;/);
  assert.match(sheets, /\.rehearsal-sheet \*[^{]*\{[^}]*will-change: auto !important;/);
});

void test('no curve is laid on the flat sheet, because one curve changes how its whole tile is drawn', (): void => {
  const sheets: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');
  assert.match(sheets, /\.rehearsal-sheet\.flat :is\(svg, canvas, \.hud-globe, \.hud-target\) \{\s*display: none;/);
  assert.match(sheets, /\.rehearsal-sheet\.flat \*,\s*\.rehearsal-sheet\.flat \*::before,\s*\.rehearsal-sheet\.flat \*::after \{\s*clip-path: none !important;/);
});

void test('the loud number stands as large as a critical hit lands, because letters that large are drawn as shapes', (): void => {
  const numbers: string = readFileSync(new URL('../render/damage-number.css', import.meta.url), 'utf8');
  const size: string | undefined = /\.damage-number\.crit \{\s*font-size: (\d+px)/.exec(numbers)?.[1];
  const landing: string | undefined = /@keyframes damage-land-hard \{\s*from \{\s*scale: ([\d.]+)/.exec(numbers)?.[1];
  assert.ok(size !== undefined && landing !== undefined);
  assert.ok(rulesFor('loud').includes(`font-size: ${size};`));
  assert.ok(rulesFor('loud').includes(`scale: ${landing};`));
});

void test('the soft arc stands between two pixels, as the shine of a globe does while its liquid moves', (): void => {
  assert.match(rulesFor('soft'), /translate: 0\.\d+px 0\.\d+px;/);
});
