import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AmbienceLoop, AmbienceStinger, AudioDef, ZoneAmbience } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);

const SWELLING_MUSIC: readonly string[] = ['music_still_reach', 'music_mended_ways', 'music_storm_rim', 'music_hideout'];
const HORN_GAP_MIN_SECONDS = 45;

void test('no zone loops the low A music that swelled like a ship horn every few seconds', (): void => {
  for (const [zone, bed] of audio.ambience) {
    const looped: ReadonlySet<string> = new Set(bed.loops.map((loop: AmbienceLoop): string => loop.sound));
    for (const id of SWELLING_MUSIC) assert.ok(!looped.has(id), `${zone} loops ${id}`);
  }
});

void test('the far horn sounds now and then, never sooner than three quarters of a minute apart', (): void => {
  const zones: readonly (readonly [string, ZoneAmbience])[] = [...audio.ambience].filter(([, bed]: readonly [string, ZoneAmbience]): boolean => bed.stingers.some((stinger: AmbienceStinger): boolean => stinger.sound === 'far_horn'));
  assert.ok(zones.length >= 15);
  for (const [zone, bed] of zones) {
    for (const stinger of bed.stingers) {
      if (stinger.sound === 'far_horn') assert.ok(stinger.minDelay >= HORN_GAP_MIN_SECONDS, `${zone} horn every ${stinger.minDelay} s`);
    }
  }
  assert.ok(zones.some(([zone]: readonly [string, ZoneAmbience]): boolean => zone === 'still_reach_3'));
  assert.ok(zones.some(([zone]: readonly [string, ZoneAmbience]): boolean => zone === 'hideout'));
});
