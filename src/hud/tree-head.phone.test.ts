import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('on a phone the header gets its extra buttons when the tree opens, never while a point is being placed', (): void => {
  const css: string = read('./tree-phone.css');
  assert.ok(css.includes('body.touch .tree-head.plain > :is(.chart-restart, .chart-share-host) {\n  display: none;'));
  assert.ok(!css.includes('.chart-restart:not(.shown)'));
  const panel: string = read('./tree-panel.ts');
  const opened: number = panel.indexOf('const opened = (): void => {');
  const toggled: number = panel.indexOf("head.classList.toggle('plain', player().allocated.length === 0);");
  assert.ok(opened >= 0);
  assert.ok(toggled > opened && toggled < panel.indexOf('};', opened));
});
