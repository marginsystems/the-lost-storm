import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mouthLevel } from './voice-speak.ts';

void test('a quiet pause closes the mouth, and the voice level is bounded after normalisation', (): void => {
  assert.equal(mouthLevel(new Float32Array(), 1), 0);
  assert.equal(mouthLevel(new Float32Array([0.004, -0.003]), 1), 0);
  const syllable = new Float32Array([0.04, -0.04, 0.06, -0.06]);
  assert.ok(mouthLevel(syllable, 1) > 0);
  assert.ok(mouthLevel(syllable, 1) < mouthLevel(syllable, 2));
  assert.equal(mouthLevel(syllable, 10), 1);
});
