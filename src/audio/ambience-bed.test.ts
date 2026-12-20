import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SoundCue } from '../../sim/audio.ts';
import type { ZoneAmbience } from '../../sim/content/audio.ts';
import { must } from '../../test/support.ts';
import { createAmbienceBed } from './ambience-bed.ts';
import type { ManifestLoader } from './manifest-loader.ts';
import type { Placement } from './mix.ts';

const LOADER: ManifestLoader = {
  current: (): null => null,
  ready: (): Promise<void> => Promise.resolve(),
  ensure: (): void => undefined,
  onLoaded: (): void => undefined,
  onFailed: (): void => undefined,
};

const ZONE: ZoneAmbience = {
  loops: [],
  score: null,
  stingers: [{ sound: 'wind_gust', volume: 0.5, minDelay: 1, maxDelay: 1, pitch: null, near: null }],
};

void test('a stinger fires once its delay has passed and again after the next delay', (): void => {
  const fired: { readonly cue: SoundCue; readonly place: Placement }[] = [];
  const bed = createAmbienceBed({
    graph: (): null => null,
    loader: LOADER,
    load: (): Promise<null> => Promise.resolve(null),
    random: (): number => 0.5,
    trigger: (cue: SoundCue, place: Placement): void => {
      fired.push({ cue, place });
    },
  });
  bed.start(ZONE, (): null => null, 1);
  bed.step(0.5);
  assert.equal(fired.length, 0);
  bed.step(0.6);
  assert.equal(fired.length, 1);
  const first = must(fired[0], 'fired stinger');
  assert.equal(first.cue.sound, 'wind_gust');
  assert.equal(first.cue.maxVoices, 1);
  assert.equal(first.place.pan, 0);
  bed.step(0.5);
  assert.equal(fired.length, 1);
  bed.step(0.6);
  assert.equal(fired.length, 2);
});

void test('stopping the bed cancels pending stingers', (): void => {
  let count: number = 0;
  const bed = createAmbienceBed({
    graph: (): null => null,
    loader: LOADER,
    load: (): Promise<null> => Promise.resolve(null),
    random: (): number => 0.5,
    trigger: (): void => {
      count += 1;
    },
  });
  bed.start(ZONE, (): null => null, 1);
  bed.stop(1);
  bed.step(5);
  assert.equal(count, 0);
});
