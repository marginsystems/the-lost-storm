import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voiceProgress } from './voice-speak.ts';

void test('portrait time uses the spoken span after the leading trim and before file silence', (): void => {
  const measure = { loudness: -24, peak: 0.2, seconds: 4, leadSeconds: 0.5, voicedSeconds: 3.5 };
  assert.equal(voiceProgress(measure, -1), 0);
  assert.equal(voiceProgress(measure, 1.5), 0.5);
  assert.equal(voiceProgress(measure, 3), 1);
  assert.equal(voiceProgress(measure, 9), 1);
  assert.equal(voiceProgress({ ...measure, voicedSeconds: 0 }, 1), 1);
});
