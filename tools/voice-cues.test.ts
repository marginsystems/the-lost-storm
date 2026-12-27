import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignMouth, transcript } from './voice-cues.ts';

void test('alignment uses spoken words while preserving internal apostrophes', (): void => {
  assert.equal(transcript("It’s the Timekeepers' brass.  Look."), "it's the timekeepers brass look");
  assert.throws((): void => {
    transcript('123');
  });
});

void test('forced alignment keeps measured gaps, merges like shapes and resolves long diphthongs', (): void => {
  const words = [
    { t: 'my', w: [{ t: 'M', b: 0, d: 0.09 }, { t: 'AY', b: 0.09, d: 0.12 }] },
    { t: '<sil>', w: [{ t: 'SIL', b: 0.21, d: 0.49 }] },
    { t: 'tent(2)', w: [{ t: 'T', b: 0.70, d: 0.07 }, { t: 'EH', b: 0.77, d: 0.1 }, { t: 'N', b: 0.87, d: 0.08 }, { t: 'T', b: 0.95, d: 0.05 }] },
  ];
  const raw = { d: 1.01, w: words };
  assert.equal(alignMouth(raw, 'my tent'), 'b9a7i5_49n7e10n13');
  assert.throws((): void => {
    alignMouth(raw, 'my tent burns');
  }, /Incomplete/u);
  assert.throws((): void => {
    alignMouth({ d: 1, w: words.slice(1) }, 'tent');
  }, /Discontinuous/u);
  assert.throws((): void => {
    alignMouth({ d: 1, w: [{ t: 'hey', w: [{ t: 'unknown', b: 0, d: 1 }] }] }, 'hey');
  }, /Unmapped/u);
});
