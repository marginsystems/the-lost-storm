import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

function headsOf(css: string, rule: string): readonly string[] {
  return css
    .split('@media')
    .slice(1)
    .filter((block: string): boolean => block.includes(rule))
    .map((block: string): string => block.slice(0, block.indexOf('{')));
}

void test('the line under the email field keeps its room on a phone, so it never runs into the footer', (): void => {
  const closed: readonly string[] = [...read('./title-page.css').matchAll(/([^{}]+)\{\s*--signin-note: 0px;/g)].map((found: RegExpMatchArray): string => found[1] ?? '');
  assert.equal(closed.length, 1);
  assert.match(closed[0] ?? '', /:not\(\.emailing\)/);
});

void test('on an upright tablet the email field takes the place of the buttons, so its line stays above the name', (): void => {
  const css: string = read('./title-account.css');
  const upright: string = '(width >= 600px) and (max-aspect-ratio: 1/1)';
  for (const rule of ['grid-template-rows: 0px var(--signin-height) var(--signin-note);', '.title-account.emailing .title-methods']) {
    assert.ok(headsOf(css, rule).some((head: string): boolean => head.includes(upright)), rule);
  }
});

void test('on a phone held sideways the update card keeps its title on one line, so it stays under the save line', (): void => {
  const css: string = read('./whats-new/whats-new.css');
  assert.ok(headsOf(css, 'text-overflow: ellipsis;').some((head: string): boolean => head.includes('(min-aspect-ratio: 195/100)') && head.includes('(max-height: 520px)')));
});
