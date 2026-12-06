import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { bodyProportions, DEFAULT_APPEARANCE, DEFAULT_PROPORTIONS, readAppearance } from './appearance.ts';

void test('legacy builds spread across proportions and a new neutral hero keeps the source frame', (): void => {
  assert.deepEqual(bodyProportions(), DEFAULT_PROPORTIONS);
  assert.deepEqual(bodyProportions(DEFAULT_APPEARANCE), DEFAULT_PROPORTIONS);
  assert.deepEqual(bodyProportions({ ...DEFAULT_APPEARANCE, physique: 100 }), {
    shoulders: 78, chest: 68, waist: 95, hips: 85, arms: 73, legs: 83,
  });
});

void test('individual proportions are sanitized and take precedence over the legacy build', (): void => {
  const appearance = must(readAppearance({
    ...DEFAULT_APPEARANCE,
    physique: 80,
    proportions: { shoulders: 122, chest: 32.4, waist: -4, hips: '91', arms: Infinity },
  }, 'woman'), 'appearance');
  assert.deepEqual(bodyProportions(appearance), { shoulders: 100, chest: 32, waist: 0, hips: 50, arms: 50, legs: 50 });
});
