import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFoldHub } from './fold-hub.ts';
import { NO_FOLD } from './purse-read.ts';
import type { SaveFold } from './purse-read.ts';

const REAL: SaveFold = { folded: [], stripped: ['a'], unverified: [] };

void test('an empty fold is dropped and a real fold waits for the first listener', (): void => {
  const hub = createFoldHub();
  hub.deliver(NO_FOLD);
  hub.deliver(REAL);
  const seen: SaveFold[] = [];
  hub.onFold((fold: SaveFold): void => {
    seen.push(fold);
  });
  assert.deepEqual(seen, [REAL]);
  hub.deliver(REAL);
  assert.equal(seen.length, 2);
});

void test('a second listener sees only later folds', (): void => {
  const hub = createFoldHub();
  const first: SaveFold[] = [];
  const second: SaveFold[] = [];
  hub.onFold((fold: SaveFold): void => {
    first.push(fold);
  });
  hub.deliver(REAL);
  hub.onFold((fold: SaveFold): void => {
    second.push(fold);
  });
  assert.equal(second.length, 0);
  hub.deliver(REAL);
  assert.equal(first.length, 2);
  assert.equal(second.length, 1);
});
