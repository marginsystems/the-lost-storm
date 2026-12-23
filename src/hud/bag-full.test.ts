import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BAG_FULL } from './bag-full.ts';

const CSS: string = readFileSync(new URL('./bag-full.css', import.meta.url), 'utf8');

function rulesFor(className: string): readonly string[] {
  return CSS.split('}').filter((rule: string): boolean => (rule.split('{')[0] ?? '').includes(`.${className}`));
}

void test('the bag button warms up and cools down, it never changes colour in one frame', (): void => {
  const rules: readonly string[] = rulesFor(BAG_FULL.buttonClass);
  assert.ok(rules.length > 0);
  for (const rule of rules) {
    assert.match(rule, /animation:/);
    assert.doesNotMatch(rule, /[\s;{](?:background-)?color:/);
  }
});

void test('only the bag is warned on a phone, not the button beside it that shows item names', (): void => {
  assert.match(BAG_FULL.button, /'inventory'/);
  assert.match(BAG_FULL.button, /:not\(\.tc-names\)$/);
});
