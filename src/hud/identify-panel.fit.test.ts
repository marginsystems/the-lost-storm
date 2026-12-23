import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { IDENTIFY_ALL } from './identify-view.ts';

const css: string = readFileSync(new URL('./trade.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const start: number = css.indexOf(`\n${selector} {`);
  assert.ok(start >= 0, selector);
  return css.slice(start, css.indexOf('}', start));
}

void test('the appraiser table is as tall as what lies on it, from the empty message up to a list that scrolls', (): void => {
  const list: string = block('.appraise-list');
  assert.ok(list.includes('flex: 0 1 auto;'));
  assert.ok(list.includes('min-height: 88px;'));
  assert.ok(list.includes('max-height: 300px;'));
});

void test('one item needs no button for all of them, so the foot closes up', (): void => {
  assert.equal(IDENTIFY_ALL.from, 2);
  const foot: string = block('.appraise-panel.lone > .appraise-foot');
  for (const closed of ['max-height: 0;', 'min-height: 0;', 'margin-top: 0;', 'opacity: 0;']) assert.ok(foot.includes(closed), closed);
  assert.ok(block('.appraise-foot').includes('max-height var(--spring-smooth-ms)'));
});
