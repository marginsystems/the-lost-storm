import assert from 'node:assert/strict';
import { test } from 'node:test';
import audioJson from '../data/audio.json' with { type: 'json' };
import type { AudioDef, WeaponCue } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);
const FOGHORN = 'water_swell';

void test('an Undertow opening, which Whirl Pit sets off every few seconds, swirls and surges instead of sounding a ship horn', (): void => {
  const opened: readonly string[] = (audio.areaStart.get('downdraught') ?? []).map((cue: WeaponCue): string => cue.sound);
  assert.ok(opened.length > 0);
  assert.ok(!opened.includes(FOGHORN), opened.join(', '));
});

void test('no cue anywhere plays the low swell that drones like a ship horn', (): void => {
  assert.ok(!JSON.stringify(audioJson).includes(`"${FOGHORN}"`));
});
