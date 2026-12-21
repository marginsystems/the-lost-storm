import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { cuesForEvent } from '../../sim/audio.ts';
import { loadAudio } from '../../sim/content/audio.ts';
import { lowpass, takeFilter } from './take-filter.ts';

void test('the heard recording determines filtering and the original cues stay local to each skill', (): void => {
  const world = arena(1);
  const audio = loadAudio(world.content);
  const banks = new Map([['squall_rise', ['wind']], ['ghost_wave_horn', ['horn']], ['wisp_whoosh', ['step']], ['bolt_whoosh', ['bolt']], ['shadow_cast', ['cast']]]);
  for (const id of ['ghost_wave', 'dodge_roll_slip', 'mist_step']) {
    const skill = must(world.content.skills.get(id), id);
    const cues = cuesForEvent(audio, world, { type: 'skill_start', actorId: world.player.id, skill, direction: { x: 1, z: 0 }, windup: 0, recovery: 0 });
    const first = must(cues[0], id);
    if (id === 'ghost_wave') {
      assert.deepEqual(first.alternates, ['shade_hush', 'squall_rise', 'shade_breath']);
      assert.deepEqual(takeFilter(first, banks, 'wind'), { sound: 'squall_rise', lowpassHz: 1000, gain: 0.84 });
      assert.equal(takeFilter(first, banks, 'horn'), undefined);
    } else if (id === 'dodge_roll_slip') {
      assert.equal(takeFilter(first, banks, 'step')?.lowpassHz, 3400);
      assert.equal(takeFilter(first, banks, 'bolt')?.lowpassHz, 3400);
      const shadow = must(cues[1], 'shadow');
      assert.equal(takeFilter(shadow, banks, 'cast')?.lowpassHz, 3400);
      assert.equal(shadow.volume, 0.168);
      assert.deepEqual(audio.skillImpact.get(id)?.map((cue): number => cue.volume), [0.18, 0.14]);
    } else {
      assert.equal(takeFilter(first, banks, 'step'), undefined);
    }
  }
});

void test('the audition low pass smooths transients at the decoded sample rate', (): void => {
  for (const rate of [24000, 44100, 48000]) {
    const samples = new Float32Array([1, 0, 0]);
    lowpass(samples, rate, 1000);
    const decay = Math.exp(-2 * Math.PI * 1000 / rate);
    assert.deepEqual(samples, new Float32Array([1 - decay, (1 - decay) * decay, (1 - decay) * decay * decay]));
  }
});
