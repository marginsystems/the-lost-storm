import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RAW_CONTENT } from './content.ts';
import { parseContent } from './parse.ts';
import { fields, items } from './read.ts';

void test('unknown mantle cuts are rejected before a monster can be dressed', (): void => {
  const example = fields(items(RAW_CONTENT.monsters, 'monsters')[0], 'monster');
  const monsters = [{ ...example, mantle: 'missing' }];
  assert.throws((): void => { parseContent({ ...RAW_CONTENT, monsters }); }, /monsters\[0\]\.mantle: expected one of/);
});
