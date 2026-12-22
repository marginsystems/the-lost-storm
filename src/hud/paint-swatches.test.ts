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
  const { still, curved, busy } = PAINT_SWATCHES;
  for (const name of [...still, ...curved, ...busy]) assert.match(rulesFor(name), /background|box-shadow|animation/, `${name} paints nothing`);
});

void test('the busy swatches repaint on every frame, because the browser draws a repaint with a program of its own', (): void => {
  for (const name of PAINT_SWATCHES.busy) {
    const motion: string | undefined = /animation: (swatch-[a-z]+) [^;]*\binfinite\b/.exec(rulesFor(name))?.[1];
    assert.ok(motion !== undefined, `${name} stands still`);
    const frames: string = css.slice(css.indexOf(`@keyframes ${motion} {`));
    assert.match(frames.slice(0, frames.indexOf('\n}')), /background-color|box-shadow/);
  }
});

void test('every swatch is a layer of its own, so one with curves does not change how the others are drawn', (): void => {
  assert.match(css, /\.swatch \{[^}]*will-change: transform;/);
});
