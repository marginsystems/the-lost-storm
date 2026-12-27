import assert from 'node:assert/strict';
import { test } from 'node:test';
import timing from '../../data/voice-cues.json' with { type: 'json' };
import { easeSpeech, STILL_LIPS, type SpeechPose } from './speech-shapes.ts';
import { mutedPose, parseRecording, recordedPose, recordingOf } from './voice-animation.ts';

void test('every baked clip has a complete sequence of bounded poses on a 10 ms grid', (): void => {
  for (const id of Object.keys(timing)) {
    const line = recordingOf(id);
    assert.ok(line !== null && line.cues.length > 0, id);
    assert.equal(line.cues[0]?.start, 0);
    for (const cue of line.cues) {
      assert.ok(cue.span > 0 && cue.start % 10 === 0 && cue.start < line.duration, id);
      for (const value of Object.values(cue.pose)) assert.ok(value >= 0 && value <= 1, id);
    }
    assert.equal(mutedPose(line, line.duration), STILL_LIPS);
  }
  assert.equal(recordingOf('not_recorded'), null);
  assert.equal(recordingOf('constructor'), null);
});

void test('malformed durations, unknown shapes and incomplete tracks fail early', (): void => {
  for (const cues of ['a0', 'a100?', 'q100', 'a100u6', 'a5', '', '_100']) {
    assert.throws((): void => {
      parseRecording({ version: '1234567890', ms: 1000, lead: 0, cues }, 'broken');
    });
  }
  assert.throws((): void => {
    parseRecording({ version: '1234567890', ms: 1000, lead: 1200, cues: 'a100' }, 'broken');
  });
});

void test('bilabial closure survives low volume while dental and labiodental contact remain distinct', (): void => {
  const line = parseRecording({ version: '1234567890', ms: 920, lead: 120, cues: '_12b10f10t10a10o10i10_20' }, 'shapes');
  const sample = (elapsedMs: number, level: number = 1, leadMs: number = 120, durationMs: number = 920): SpeechPose | null => recordedPose(line, { elapsedMs, leadMs, durationMs }, level);
  assert.equal(sample(-1), STILL_LIPS);
  assert.equal(sample(30, 0)?.press, 1);
  assert.equal(sample(30, 1)?.open, 0);
  assert.equal(sample(130)?.bite, 1);
  assert.equal(sample(130)?.tongue, 0);
  assert.equal(sample(230)?.tongue, 1);
  assert.equal(sample(230)?.bite, 0);
  assert.ok((sample(330)?.open ?? 0) > 0.9);
  assert.ok((sample(430)?.round ?? 0) > 0.9);
  assert.ok((sample(530)?.wide ?? 0) > 0.9);
  assert.equal(sample(700), STILL_LIPS);
  assert.deepEqual(sample(430, 1, 146, 947), sample(430));
  assert.equal(sample(430, 1, 120, 2200), null);
  assert.equal(recordedPose(line, { version: '8888888888', elapsedMs: 430, leadMs: 120, durationMs: 920 }, 1), null);
  assert.deepEqual(mutedPose(line, 430), sample(430));
  assert.ok((sample(90)?.press ?? 0) > 0.45 && (sample(90)?.bite ?? 0) > 0.45);
});

void test('a short lip closure remains visible between vowels at different frame phases', (): void => {
  const line = parseRecording({ version: '1234567890', ms: 500, lead: 0, cues: 'a10b5o10_25' }, 'stop');
  for (const hz of [30, 60, 120]) {
    const step = 1000 / hz;
    for (let offset = 0; offset < step; offset += 1) {
      let lips = STILL_LIPS;
      let closure = 0;
      for (let time = offset; time < line.duration; time += step) {
        lips = easeSpeech(lips, mutedPose(line, time), step / 1000);
        if (time >= 100 && time < 150) closure = Math.max(closure, lips.press);
      }
      assert.ok(closure > 0.75, `${hz} Hz at ${offset} ms reached ${closure}`);
      assert.ok(lips.open < 0.01);
    }
  }
});
