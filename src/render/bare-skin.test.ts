import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARE_SKIN, isBareSkin, NETTED_SKIN } from './bare-skin.ts';

void test('skin under a net is coloured like the rest of the skin, and cloth is not', (): void => {
  assert.equal(isBareSkin(BARE_SKIN), true);
  assert.equal(isBareSkin(NETTED_SKIN), true);
  assert.equal(isBareSkin('cloth'), false);
  assert.equal(isBareSkin(''), false);
});
