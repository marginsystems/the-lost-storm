import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepFirst } from './character-library.ts';

void test('a body made twice at once is kept once, and the first one stays', (): void => {
  const known: Map<string, object> = new Map<string, object>();
  const first: object = {};
  keepFirst(known, 'human_elder', first);
  keepFirst(known, 'human_elder', {});
  assert.equal(known.get('human_elder'), first);
  assert.equal(known.size, 1);
});
