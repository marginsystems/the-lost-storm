import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARE_SKIN, isFittedSkin, NETTED_SKIN } from './bare-skin.ts';

void test('the skin modelled into a piece cut for one body is told apart from its cloth', (): void => {
  const fitted: { readonly frames: readonly string[] } = { frames: ['mage'] };
  assert.equal(isFittedSkin(fitted, BARE_SKIN), true);
  assert.equal(isFittedSkin(fitted, NETTED_SKIN), true);
  assert.equal(isFittedSkin(fitted, 'cloth'), false);
});

void test('a piece every body shares keeps the hands and necks it always showed', (): void => {
  assert.equal(isFittedSkin({}, BARE_SKIN), false);
  assert.equal(isFittedSkin({}, NETTED_SKIN), false);
});
