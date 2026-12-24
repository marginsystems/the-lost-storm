import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hairCoverOf } from './hair-cover.ts';

const HOOD = { covers: ['hair'], showsFringe: true } as const;
const HELMET = { covers: ['hair'] } as const;
const COAT = { covers: [] } as const;

void test('what she wears decides how much of her hair is left in view', (): void => {
  assert.equal(hairCoverOf([]), 'none');
  assert.equal(hairCoverOf([COAT]), 'none');
  assert.equal(hairCoverOf([COAT, HOOD]), 'hood');
  assert.equal(hairCoverOf([COAT, HELMET]), 'helmet');
});

void test('a closed helmet wins over an open hood', (): void => {
  assert.equal(hairCoverOf([HOOD, HELMET]), 'helmet');
  assert.equal(hairCoverOf([HELMET, HOOD]), 'helmet');
});
