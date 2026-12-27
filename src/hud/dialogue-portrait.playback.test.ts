import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLine } from './dialogue-portrait.ts';
import { easeSpeech, STILL_LIPS } from '../audio/speech-shapes.ts';

void test('late voice playback replaces the reading clock without restarting fallback on pauses, skip or natural completion', (): void => {
  const line = readLine('ooo', 2000);
  assert.ok((line(null, 50)?.round ?? 0) > 0.9);
  assert.ok((line({ progress: 0.5, level: 1 }, 1200)?.round ?? 0) > 0.9);
  assert.deepEqual(line({ progress: 0.6, level: 0 }, 1230), STILL_LIPS);
  assert.equal(line(null, 1300), STILL_LIPS);
  const skipped = readLine('ee', 1500);
  assert.ok((skipped({ progress: 0.3, level: 1 }, 25)?.wide ?? 0) > 0.9);
  assert.equal(skipped(null, 47), STILL_LIPS);
  assert.ok((readLine('a', 1500)(null, 48)?.open ?? 0) > 0.8);
});

void test('a voice ending mid-vowel eases back to rest while a motionless frame resets immediately', (): void => {
  const line = readLine('aaa', 1500);
  const open = line({ progress: 0.5, level: 1 }, 400);
  assert.ok(open !== null && open.open > 0.5);
  const end = line(null, 410);
  const release = easeSpeech(open, end, 0.01);
  assert.ok(release.open > 0 && release.open < open.open);
  assert.ok(easeSpeech(release, end, 0.3).open < 0.001);
  assert.equal(easeSpeech(open, end, 0), STILL_LIPS);
});
