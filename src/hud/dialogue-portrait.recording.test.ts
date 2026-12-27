import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STILL_LIPS } from '../audio/speech-shapes.ts';
import { readLine } from './dialogue-portrait.ts';

void test('the Guide waits for audio, follows the original voice under translated text and stays silent when cut', (): void => {
  const read = readLine('mmmm', 1600, 'warden_guide_road');
  assert.equal(read({ waiting: true, level: 0, progress: 0 }, 500), STILL_LIPS);
  const sample = { level: 1, progress: 0.1, recording: { leadMs: 13, durationMs: 929, elapsedMs: 390 } };
  assert.ok((read(sample, 1000)?.round ?? 0) > 0.9);
  assert.ok((read({ ...sample, recording: { ...sample.recording, elapsedMs: 520 } }, 1100)?.teeth ?? 0) > 0.9);
  assert.equal(read({ ...sample, waiting: true }, 1200), STILL_LIPS);
  assert.ok((read(sample, 1350)?.round ?? 0) > 0.9);
  assert.equal(read(null, 1390), STILL_LIPS);
  const replay = readLine('mmmm', 1600, 'warden_guide_road');
  assert.ok((replay(null, 390)?.round ?? 0) > 0.9);
  assert.equal(replay(null, 750), STILL_LIPS);
  assert.ok((replay({ ...sample, recording: { ...sample.recording, durationMs: 2400 } }, 900)?.press ?? 0) > 0.5);
});

void test('loading time does not skip the first mouth shape if a recording fails', (): void => {
  const read = readLine('oooo', 1600, 'warden_guide_road');
  assert.equal(read({ waiting: true, level: 0, progress: 0 }, 1800), STILL_LIPS);
  assert.ok((read(null, 1810)?.teeth ?? 0) > 0.9);
  assert.equal(read(null, 2800), STILL_LIPS);
});
