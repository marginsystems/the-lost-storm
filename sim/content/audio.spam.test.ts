import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import audioJson from '../../data/audio.json' with { type: 'json' };
import type { AudioDef, CueDef, KnownIds } from './audio.ts';
import { knownIdsOf, loadAudio, parseAudio } from './audio.ts';
import { loadContent } from './content.ts';
import { ContentError } from './read.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();
const known: KnownIds = knownIdsOf(content);

function withClick(cue: Record<string, unknown>): unknown {
  const copy: unknown = JSON.parse(JSON.stringify(audioJson));
  if (typeof copy !== 'object' || copy === null) throw new Error('audio.json is not an object');
  const draft: Record<string, unknown> = Object.fromEntries(Object.entries(copy));
  draft['ui'] = { click: [cue, { sound: 'ui_click' }] };
  return draft;
}

function clicks(cue: Record<string, unknown>): readonly CueDef[] {
  return must(parseAudio(withClick(cue), known).ui.get('click'), 'click cues');
}

function rejects(cue: Record<string, unknown>, pattern: RegExp): void {
  assert.throws(
    (): AudioDef => parseAudio(withClick(cue), known),
    (error: unknown): boolean => error instanceof ContentError && pattern.test(error.message),
  );
}

void test('a cue may start a little way into its take and soften when it repeats quickly', (): void => {
  const both: readonly CueDef[] = clicks({ sound: 'ui_click', startOffset: 0.03, repeat: { within: 3, gain: 0.85, floor: 0.6 } });
  const tuned: CueDef = must(both[0], 'tuned cue');
  const plain: CueDef = must(both[1], 'plain cue');
  assert.equal(tuned.startOffset, 0.03);
  assert.deepEqual(tuned.repeat, { within: 3, gain: 0.85, floor: 0.6 });
  assert.equal(plain.startOffset, 0);
  assert.equal(plain.repeat, null);
});

void test('a start offset past a quarter second or a repeat rule out of range is rejected', (): void => {
  rejects({ sound: 'ui_click', startOffset: 0.4 }, /ui\.click\[0\]\.startOffset/);
  rejects({ sound: 'ui_click', startOffset: -0.01 }, /startOffset/);
  rejects({ sound: 'ui_click', repeat: { within: 3, gain: 1.2, floor: 0.6 } }, /repeat\.gain/);
  rejects({ sound: 'ui_click', repeat: { within: 3, gain: 0.8, floor: 0 } }, /repeat\.floor/);
  rejects({ sound: 'ui_click', repeat: { within: 0, gain: 0.8, floor: 0.6 } }, /repeat\.within/);
  rejects({ sound: 'ui_click', repeat: { gain: 0.8, floor: 0.6 } }, /repeat\.within/);
  rejects({ sound: 'ui_click', repeat: 0.8 }, /repeat/);
});

void test('Flashover, cast again and again, varies every layer and settles its cast and wings lower', (): void => {
  const audio: AudioDef = loadAudio(content);
  const cast: CueDef = must(audio.skillStart.get('flashover')?.[0], 'flashover cast');
  const wings: CueDef = must(audio.projectileSpawn.get('flashover')?.[0], 'flashover wings');
  const strike: CueDef = must(audio.skillHit.get('flashover')?.[0], 'flashover strike');
  for (const cue of [cast, wings, strike]) {
    assert.ok(cue.pitch !== null && cue.pitch.max - cue.pitch.min >= 0.15, cue.sound);
    assert.ok(cue.volumeJitter !== null && cue.volumeJitter >= 0.12, cue.sound);
    assert.ok(cue.repeat !== null && cue.repeat.floor < 1, cue.sound);
  }
  assert.ok(cast.startOffset > 0 && wings.startOffset > 0);
  assert.equal(strike.startOffset, 0);
});
