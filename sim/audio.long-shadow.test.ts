import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AudioDef, CueTable, WeaponCue } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);

function sounds(table: CueTable, key: string): string[] {
  return (table.get(key) ?? []).map((cue: WeaponCue): string => cue.sound);
}

void test('every step the Long Shadow takes through the mist is heard leaving and arriving, without a monster sound', (): void => {
  for (const skill of ['mist_step', 'dodge_roll_slip']) {
    assert.ok(sounds(audio.skillStart, skill).length > 0, `${skill} has no start sound`);
    assert.ok(sounds(audio.skillImpact, skill).length > 0, `${skill} has no arrival sound`);
    assert.ok(!sounds(audio.skillStart, skill).includes('hex_charge'), `${skill} starts with a hexer's sound`);
    assert.ok(!sounds(audio.skillStart, skill).includes('footstep_stone'), `${skill} starts with a footstep`);
  }
});

void test('Ghost Wave opens with the horn and its echoes, and is heard passing through each body it hits', (): void => {
  assert.deepEqual(sounds(audio.skillStart, 'ghost_wave'), ['ghost_wave_horn']);
  assert.ok(sounds(audio.skillHit, 'ghost_wave').length > 0);
});

void test('Umbra is heard when it opens, while it stands, when it bites and when it ends', (): void => {
  for (const table of [audio.skillStart, audio.areaStart, audio.areaPulse, audio.areaStrike, audio.areaEnd]) assert.ok(sounds(table, 'umbra').length > 0);
});

void test('the armoured monsters of the first caves ring like armour when hit and when struck hard, and every one makes a sound when it falls', (): void => {
  for (const monster of ['stoneling', 'timekeeper_rank', 'timekeeper_marshal']) {
    assert.deepEqual(sounds(audio.hit, monster), ['hit_shell'], monster);
    assert.deepEqual(sounds(audio.critHit, monster), ['hit_shell_crit'], monster);
    assert.ok(sounds(audio.death, monster).length > 0, monster);
  }
});
