import assert from 'node:assert/strict';
import { test } from 'node:test';
import { easeSpeech, silentSpeech, speechPose, speechTrack, STILL_LIPS, type SpeechPose } from './speech-shapes.ts';

function center(text: string, level: number = 1): SpeechPose {
  return speechPose(speechTrack(text, 1400), { progress: 0.5, level });
}

void test('letter groups shape the mouth independently of volume', (): void => {
  const round = center('oo');
  const wide = center('ee');
  const open = center('a');
  assert.ok(round.round > 0.9 && round.wide === 0);
  assert.ok(wide.wide > 0.9 && wide.round === 0);
  assert.ok(open.open > round.open && open.open > wide.open);
  assert.ok(center('sh').round > 0 && center('sh').teeth > 0.6);
  for (const fricative of ['f', 'ph', 'v', 's', 'z']) {
    const pose = center(fricative);
    assert.ok(pose.teeth > 0.9 && pose.open < wide.open && pose.open > 0);
  }
  for (const stop of ['b', 'm', 'p']) {
    const pose = center(stop);
    assert.equal(pose.open, 0);
    assert.equal(pose.press, 1);
  }
  assert.ok(center('o', 0.4).open < round.open / 2);
  assert.deepEqual(center('o', 0), STILL_LIPS);
  assert.deepEqual(center('É'), wide);
  assert.deepEqual(center('м'), center('m'));
});

void test('rest, punctuation and final closure follow clip time or a bounded silent reading', (): void => {
  const track = speechTrack('o... o', 3000);
  const short = speechTrack('o, o', 3000);
  assert.ok(track.duration > short.duration && short.duration > speechTrack('o o', 3000).duration);
  assert.ok(silentSpeech(track, track.duration * 0.12).round > 0.9);
  assert.deepEqual(silentSpeech(track, track.duration * 0.5), STILL_LIPS);
  assert.ok(speechPose(track, { progress: 0.88, level: 1 }).round > 0.9);
  assert.deepEqual(speechPose(track, { progress: 1, level: 1 }), STILL_LIPS);
  assert.deepEqual(speechPose(track, { progress: 0, level: 1 }), STILL_LIPS);
  assert.deepEqual(silentSpeech(track, 3000), STILL_LIPS);
  assert.deepEqual(silentSpeech(speechTrack('a', 0), 0), STILL_LIPS);
  assert.ok(speechTrack('A long line of dialogue', 800).duration < 800);
});

void test('smoothing remains independent of frame count, closes firmly on plosives and resets on skip or reduced motion', (): void => {
  const start = center('o');
  const goal = center('f');
  const one = easeSpeech(start, goal, 0.04);
  const two = easeSpeech(easeSpeech(start, goal, 0.02), goal, 0.02);
  assert.ok(Math.abs(one.open - two.open) < 1e-6 && Math.abs(one.teeth - two.teeth) < 1e-6);
  assert.ok(one.teeth > 0 && one.teeth < 1);
  const closure = easeSpeech(start, center('b'), 0.04);
  assert.ok(closure.open < 0.04 && closure.press > 0.95);
  assert.deepEqual(easeSpeech(one, null, 0.02), STILL_LIPS);
  assert.deepEqual(easeSpeech(one, goal, 0), STILL_LIPS);
});
