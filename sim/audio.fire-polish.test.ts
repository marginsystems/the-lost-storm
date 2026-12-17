import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import type { AudioDef, WeaponCue } from './content/audio.ts';
import { loadAudio } from './content/audio.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';

const content: Content = loadContent();
const audio: AudioDef = loadAudio(content);

function soundsOf(list: readonly WeaponCue[] | undefined): string[] {
  return (list ?? []).map((cue: WeaponCue): string => cue.sound);
}

void test('fire skills use dedicated windup, wall, flare, surge and slam cues without starving each other on fire_ignite', (): void => {
  assert.deepEqual(soundsOf(audio.skillStart.get('fire_burst')), ['fire_burst_ignite']);
  assert.deepEqual(soundsOf(audio.skillStart.get('bellows')), ['bellows_inhale']);
  assert.ok(soundsOf(audio.skillStart.get('inferno')).includes('banked_fire_rise'));
  assert.deepEqual(soundsOf(audio.areaStart.get('firewall_segment')), ['firewall_rise']);
  assert.deepEqual(soundsOf(audio.skillImpact.get('flashover_burst')), ['flashover_burst']);
  assert.ok(soundsOf(audio.skillHit.get('firewall_slam')).includes('firewall_flare'));
  assert.deepEqual(soundsOf(audio.skillStart.get('banked_fire')), ['banked_fire_rise']);
  assert.ok(soundsOf(audio.areaStart.get('hearth_aura')).includes('banked_fire_rise'));
  const flashoverStart: WeaponCue = must(audio.skillStart.get('flashover')?.[0], 'flashover start');
  const flashoverBird: WeaponCue = must(audio.projectileSpawn.get('flashover')?.[0], 'flashover bird');
  assert.ok(flashoverStart.maxVoices >= 2);
  assert.ok(flashoverStart.volume < flashoverBird.volume);
});

void test('spammed fire skills pile up at most a few short voices', (): void => {
  const spammed: readonly (readonly [string, ReadonlyMap<string, readonly WeaponCue[]>])[] = [
    ['flashover_burst', audio.skillImpact],
    ['flashover', audio.skillHit],
    ['ember_swift_landing', audio.skillHit],
    ['cleave_firewheel', audio.skillHit],
    ['cleave_firewheel', audio.skillStart],
  ];
  for (const [id, table] of spammed) {
    for (const cue of must(table.get(id), id)) {
      assert.ok(cue.maxVoices <= 4, `${id} ${cue.sound} voices`);
      assert.ok(cue.cooldown > 0, `${id} ${cue.sound} cooldown`);
    }
  }
});

void test('Firewheel turns with a swirl of flame, never the greatsword whoosh, and each hit it lands sounds like fire', (): void => {
  assert.deepEqual(soundsOf(audio.skillStart.get('cleave_firewheel')), ['firewheel_turn', 'fire_crack']);
  assert.deepEqual(soundsOf(audio.skillHit.get('cleave_firewheel')), ['fire_strike']);
});

void test('early Act I, cave and lava monsters have distinct aggro and death audio cues', (): void => {
  for (const id of ['first_brute', 'first_thrower', 'cinder_imp', 'stoneling', 'magma_stoneling', 'cave_wasp', 'cave_serpent', 'sundercoil']) {
    assert.ok((audio.aggro.get(id)?.length ?? 0) > 0, `${id} aggro`);
    assert.ok((audio.death.get(id)?.length ?? 0) > 0, `${id} death`);
  }
  assert.deepEqual(soundsOf(audio.aggro.get('cinder_imp')), ['cinder_imp_cackle']);
  assert.deepEqual(soundsOf(audio.death.get('cinder_imp')), ['cinder_imp_death']);
  assert.deepEqual(soundsOf(audio.aggro.get('stoneling')), ['stoneling_grind']);
  assert.deepEqual(soundsOf(audio.death.get('stoneling')), ['stoneling_shatter']);
  assert.deepEqual(soundsOf(audio.aggro.get('cave_wasp')), ['wasp_chitter']);
  assert.deepEqual(soundsOf(audio.aggro.get('cave_serpent')), ['serpent_hiss']);
});
