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

void test('Undertow, Breaker and Imp Firebolt sound like water and fire rather than a hexer', (): void => {
  assert.ok(!sounds(audio.skillStart, 'downdraught').includes('hex_charge'));
  assert.ok(!sounds(audio.skillStart, 'imp_firebolt').includes('hex_charge'));
  assert.deepEqual(sounds(audio.skillStart, 'downdraught'), ['water_cast']);
  assert.ok(sounds(audio.areaStart, 'downdraught').includes('water_swell'));
  assert.ok(sounds(audio.areaStrike, 'downdraught').includes('water_crash_heavy'));
  assert.deepEqual(sounds(audio.skillStart, 'downdraught_updraught'), ['water_surge']);
  assert.ok(sounds(audio.skillImpact, 'downdraught_updraught').includes('water_crash_heavy'));
  assert.ok(sounds(audio.skillHit, 'downdraught_updraught').includes('water_splash'));
  assert.ok(sounds(audio.skillStart, 'imp_firebolt').includes('fire_ignite'));
});

void test('specialty skill transforms have dedicated audio instead of falling back to base forms', (): void => {
  for (const id of ['storm_bolt_lance', 'storm_bolt_echo', 'thunderhead_leap', 'cleave_heave', 'dodge_roll_shoulder']) {
    assert.ok(sounds(audio.skillStart, id).length > 0, `${id} has no dedicated start sound`);
  }
  assert.ok(sounds(audio.skillImpact, 'storm_bolt_lance').includes('thunder_crack'));
  assert.ok(sounds(audio.projectileSpawn, 'storm_bolt_echo').includes('spark_tick'));
  assert.ok(sounds(audio.skillImpact, 'thunderhead_leap').includes('thunder_crack'));
  assert.ok(sounds(audio.skillHit, 'cleave_heave').includes('fire_strike'));
  assert.ok(sounds(audio.skillStart, 'dodge_roll_shoulder').includes('slam_heavy'));
});

void test('every monster in the game has a custom death sound and every living monster announces itself on aggro', (): void => {
  const stationary: ReadonlySet<string> = new Set<string>(['count_clock_a', 'count_clock_b', 'ledger_book']);
  for (const monster of content.monsters.values()) {
    assert.ok(sounds(audio.death, monster.id).length > 0, `${monster.id} has no custom death sound`);
    if (!stationary.has(monster.id)) {
      assert.ok(sounds(audio.aggro, monster.id).length > 0, `${monster.id} has no custom aggro sound`);
    }
  }
  assert.ok(sounds(audio.skillImpact, 'ledger_hour').includes('ground_boom'));
  assert.ok(sounds(audio.skillImpact, 'ledger_hands').includes('slam_heavy'));
});
