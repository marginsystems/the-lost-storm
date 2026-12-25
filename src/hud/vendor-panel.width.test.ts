import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function rule(file: string, selector: string): string {
  const css: string = readFileSync(new URL(file, import.meta.url), 'utf8');
  return css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector) ?? '';
}

void test('words that come and go in the trader panel and under the bag never set the width of the panel', (): void => {
  const contained: string = 'contain: inline-size;';
  assert.ok(rule('./trade.css', '.vendor-panel > :is(.trade-head, .trade-sell-head, .trade-sale)').includes(contained));
  assert.ok(rule('./trade.css', '.flask-offers').includes(contained));
  assert.ok(rule('./bag-identify.css', '.bag-identify').includes(contained));
});

void test('the quick buttons of the trader wrap and fill the row they wrap to', (): void => {
  assert.ok(rule('./stash-tools.css', '.trade-quick-row').includes('flex-wrap: wrap;'));
  assert.ok(rule('./stash-tools.css', '.trade-quick-row > .trade-quick').includes('flex: 1 1 auto;'));
});
