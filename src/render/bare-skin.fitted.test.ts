import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARE_SKIN, isBareSkin, isBodyPart, isFittedSkin, NETTED_SKIN, PAINTED_NAIL } from './bare-skin.ts';

void test('the skin modelled into a piece cut for one body is told apart from its cloth', (): void => {
  const fitted: { readonly frames: readonly string[] } = { frames: ['mage'] };
  assert.equal(isFittedSkin(fitted, BARE_SKIN), true);
  assert.equal(isFittedSkin(fitted, NETTED_SKIN), true);
  assert.equal(isFittedSkin(fitted, 'cloth'), false);
});

void test('painted nails go where her skin goes, but keep their own colour', (): void => {
  assert.equal(isFittedSkin({ frames: ['mage'] }, PAINTED_NAIL), true);
  assert.equal(isFittedSkin({}, PAINTED_NAIL), false);
  assert.equal(isBareSkin(PAINTED_NAIL), false);
});

void test('the picture of a piece every body shares keeps the hands and necks it always showed', (): void => {
  assert.equal(isFittedSkin({}, BARE_SKIN), false);
  assert.equal(isFittedSkin({}, NETTED_SKIN), false);
});

void test('skin, netted skin and nails are the body, whoever the piece is cut for, and cloth is not', (): void => {
  assert.deepEqual([BARE_SKIN, NETTED_SKIN, PAINTED_NAIL, 'cloth', ''].map(isBodyPart), [true, true, true, false, false]);
});
