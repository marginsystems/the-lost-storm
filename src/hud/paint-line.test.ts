import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./paint-line.css', import.meta.url), 'utf8');
const strip: string = readFileSync(new URL('./paint-rehearsal.css', import.meta.url), 'utf8');
const FAINTEST_SEEN = 0.05;
const NARROWEST_SCREEN = 320;

function ruleOf(selector: string, sheet: string = css): string {
  const start: number = sheet.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} has no rule`);
  return sheet.slice(start, sheet.indexOf('}', start));
}

function valueOf(rule: string, property: string): number {
  const found: RegExpExecArray | null = new RegExp(`\\n  ${property}: ([\\d.]+)(?:px)?;`).exec(rule);
  assert.ok(found !== null, `${property} is not set`);
  return Number(found[1]);
}

void test('the word over the loading cover is too faint to be read', (): void => {
  assert.ok(valueOf(ruleOf('.rehearsal-line'), 'opacity') <= FAINTEST_SEEN);
});

void test('the word lies over the loading cover, which fills the screen, because nothing under a solid cover is drawn', (): void => {
  assert.equal(valueOf(ruleOf('.rehearsal-line'), 'z-index'), valueOf(ruleOf('.paint-rehearsal-over', strip), 'z-index'));
});

void test('the word stands on the screen of the narrowest phone and below the strip of the other samples, whose clip would keep the browser from drawing it as it draws a real line', (): void => {
  const line: string = ruleOf('.rehearsal-line');
  assert.ok(valueOf(line, 'left') + valueOf(line, 'width') <= NARROWEST_SCREEN);
  const box: string = ruleOf('.paint-rehearsal-over', strip);
  assert.ok(valueOf(line, 'top') >= valueOf(box, 'top') + valueOf(box, 'height'));
});

void test('the word fades in place without ever being whole or gone, inside a line that fades as well', (): void => {
  assert.match(ruleOf('.rehearsal-line-word'), /animation: line-word [^;]* infinite alternate;/);
  const fading: string = css.slice(css.indexOf('@keyframes line-word {'));
  const strengths: readonly number[] = [...fading.matchAll(/opacity: ([\d.]+);/g)].map((found: RegExpExecArray): number => Number(found[1]));
  assert.equal(strengths.length, 2);
  assert.ok(strengths.every((strength: number): boolean => strength > 0 && strength < 1));
});

void test('the word keeps the shape the browser was seen to need the program for: a soft shadow wider than the line is tall, between two pixels, on a line that has a back of its own', (): void => {
  const word: string = ruleOf('.rehearsal-line-word');
  const line: string = ruleOf('.rehearsal-line');
  const blur: RegExpExecArray | null = /0 0 (\d+)px #000;/.exec(word);
  assert.ok(blur !== null);
  assert.ok(valueOf(word, 'top') - Number(blur[1]) < 0);
  assert.ok(!Number.isInteger(valueOf(word, 'left')));
  assert.ok(valueOf(word, 'left') + valueOf(word, 'font-size') < valueOf(line, 'width'));
  assert.match(ruleOf('.rehearsal-line-back'), /background: linear-gradient\(/);
});
