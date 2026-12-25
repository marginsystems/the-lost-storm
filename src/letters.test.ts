import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lettersOf } from './letters.ts';

void test('a name is cut into the letters a reader sees, with a joined sign kept whole', (): void => {
  assert.deepEqual(lettersOf('Osk'), ['O', 's', 'k']);
  assert.deepEqual(lettersOf('e\u0301a'), ['e\u0301', 'a']);
  assert.deepEqual(lettersOf(''), []);
});

void test('a browser that cannot cut text into letters still gets every character once, in order', (): void => {
  assert.deepEqual(lettersOf('Osk', {}), ['O', 's', 'k']);
  assert.equal(lettersOf('e\u0301\u{1F5E1}a', {}).join(''), 'e\u0301\u{1F5E1}a');
});
