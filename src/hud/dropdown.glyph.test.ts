import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

void test('the caret and check glyphs fill their boxes instead of sitting on the text baseline', (): void => {
  const sheet: string = readFileSync(new URL('./dropdown.css', import.meta.url), 'utf8');
  const rule: RegExpMatchArray | undefined = [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((each: RegExpMatchArray): boolean => (each[1] ?? '').includes('.dropdown-caret-glyph'));
  const selectors: string = rule?.[1] ?? '';
  const body: string = rule?.[2] ?? '';
  assert.match(selectors, /\.dropdown-check-glyph/);
  assert.match(body, /display:\s*block;/);
  assert.match(body, /height:\s*100%;/);
});
