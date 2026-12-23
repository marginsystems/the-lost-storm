import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css: string = readFileSync(new URL('./banners.css', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const block: string | undefined = css.split('}').find((part: string): boolean => (part.split('{')[0] ?? '').trim() === selector);
  return block === undefined ? '' : (block.split('{')[1] ?? '');
}

void test('a title as wide as its words cannot push its column past the box it stands in', (): void => {
  assert.ok(ruleBody('.banner').includes('width: max-content'));
  assert.ok(ruleBody('.hud-banners').includes('grid-template-columns: minmax(0, 1fr)'));
});
