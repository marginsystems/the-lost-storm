import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

void test('the places of a shared build are marked on the element the tree draws', (): void => {
  const marked: string | undefined = /\.([a-z-]+)\.shared-target/.exec(read('./tree-share.css'))?.[1];
  assert.equal(marked, 'tree-socket');
  assert.match(read('./tree-sockets.ts'), /el\('button', `tree-socket /);
});
