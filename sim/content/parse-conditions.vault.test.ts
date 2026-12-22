import assert from 'node:assert/strict';
import { test } from 'node:test';
import { condition } from './parse-conditions.ts';

void test('a vault condition may name a state, a form or neither, and nothing unknown', (): void => {
  assert.deepEqual(condition({ type: 'vault' }, 'test'), { type: 'vault', is: null, form: null, not: false });
  assert.deepEqual(condition({ type: 'vault', is: 'twin', form: 'folio', not: true }, 'test'), { type: 'vault', is: 'twin', form: 'folio', not: true });
  assert.throws((): unknown => condition({ type: 'vault', is: 'ajar' }, 'test'));
  assert.throws((): unknown => condition({ type: 'vault', form: 'crypt' }, 'test'));
});
