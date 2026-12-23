import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sparesData } from './connection.ts';

void test('a player who saves data, or is on a very slow line, is spared; everyone else is not', (): void => {
  assert.equal(sparesData({ connection: { saveData: true, effectiveType: '4g' } }), true);
  assert.equal(sparesData({ connection: { saveData: false, effectiveType: '2g' } }), true);
  assert.equal(sparesData({ connection: { saveData: false, effectiveType: 'slow-2g' } }), true);
  assert.equal(sparesData({ connection: { saveData: false, effectiveType: '3g' } }), false);
  assert.equal(sparesData({ connection: {} }), false);
});

void test('a browser that says nothing about its line, such as Safari, is not held back', (): void => {
  assert.equal(sparesData({}), false);
  assert.equal(sparesData({ connection: null }), false);
  assert.equal(sparesData(undefined), false);
});
