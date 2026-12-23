import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('the suggestions button goes back to its own word when the tree opens and when a place is taken', (): void => {
  const panel: string = read('./tree-panel.ts');
  assert.equal(panel.split('treeSearch.rest();').length - 1, 2);
  assert.ok(read('./tree-search.ts').includes("setText(suggest, t('Suggestions'), true);"));
});

void test('the suggestions button keeps its width while its words change', (): void => {
  assert.match(read('./tree.css'), /\.chart-suggest \{\s*min-width: /);
});

void test('the search on the skill tree has no clear mark drawn by the browser', (): void => {
  assert.ok(!read('./tree-head.ts').includes("search.type = 'search'"));
});
