import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./character.css', import.meta.url), 'utf8');
const panel: string = readFileSync(new URL('./character-panel.ts', import.meta.url), 'utf8');

function sizes(sheet: string): readonly number[] {
  return [...sheet.matchAll(/font-size: (\d+)px/g)].map((found: RegExpMatchArray): number => Number(found[1]));
}

function phoneRules(): string {
  return css.slice(css.indexOf('@media (max-width: 900px), (max-height: 500px)'));
}

void test('nothing on the character sheet is smaller than 12 px, except the base heading other sheets share', (): void => {
  const own: string = css.replace(/\.cs-heading \{\s*margin: 0 0 2px;[^}]*\}/, '');
  for (const size of sizes(own)) assert.ok(size >= 12, `${size}px`);
});

void test('on a phone the figures are read at arm length and a thumb can hold one row', (): void => {
  const phone: string = phoneRules();
  assert.ok(sizes(phone).length > 0);
  for (const size of sizes(phone)) assert.ok(size >= 13, `${size}px`);
  assert.match(phone, /:is\(\.cs-row, \.cs-skill\):not\(\.cs-heading\) \{[^}]*min-height: 32px;/);
  assert.match(phone, /\.chart-share-btn \{\s*height: 44px;/);
});

void test('columns fold to one when the sheet is narrow, with no width to keep in step', (): void => {
  const folding: number = css.split('repeat(auto-fit, minmax(min(100%, 180px), 1fr))').length - 1;
  assert.equal(folding, 3);
});

void test('the skills stand under the offence figures, so both columns are about as tall', (): void => {
  assert.match(panel, /t\('Skills'\), column\)/);
  assert.match(panel, /'cs-skills', column\)/);
});

void test('a figure that is still zero is quiet, and fades up when it is earned', (): void => {
  assert.match(css, /\.cs-value\.nothing \{\s*opacity: 0\.\d+;/);
  assert.match(css, /\.cs-value \{[^}]*transition: opacity var\(--spring-smooth-ms\) var\(--spring-smooth\);/);
});
