import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lineParts } from './line-parts.ts';

void test('a line splits at its marks into parts that still read as the whole line together', (): void => {
  const line: string = 'Depth 78 · 40% · +180% gold';
  assert.deepEqual(lineParts(line), ['Depth 78', ' · 40%', ' · +180% gold']);
  assert.equal(lineParts(line).join(''), line);
});

void test('a line with no mark stays one part', (): void => {
  assert.deepEqual(lineParts('8:00 left'), ['8:00 left']);
  assert.deepEqual(lineParts(''), ['']);
});
