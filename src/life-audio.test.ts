import { createTicket, type SoundTicket } from './audio/held.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AudioDef } from '../sim/content/audio.ts';
import { loadAudio } from '../sim/content/audio.ts';
import { loadContent } from '../sim/content/content.ts';
import { cuesForLife } from '../sim/audio.ts';
import type { SoundCue } from '../sim/audio.ts';
import { createLifePlayback, lifeSounds } from './life-audio.ts';

const audio: AudioDef = loadAudio(loadContent());

void test('bats leaving a roost sound at the roost, and a lone bat crossing sounds where it is', (): void => {
  const heard = lifeSounds([
    { type: 'bats-disturbed', x: 12, y: 1, z: 30, count: 3 },
    { type: 'bat-flyby', x: 5, y: 2, z: 6 },
  ]);
  assert.deepEqual(heard, [
    { event: 'bats_disturbed', at: { x: 12, z: 30 } },
    { event: 'bat_flyby', at: { x: 5, z: 6 } },
  ]);
});

void test('a disturbed roost plays wing flaps and a squeak with a long wait before the next squeak, a flyby only wings', (): void => {
  const disturbed: readonly SoundCue[] = cuesForLife(audio, 'bats_disturbed', { x: 12, z: 30 });
  assert.deepEqual(disturbed.map((cue: SoundCue): string => cue.sound), ['bat_flutter', 'bat_squeak']);
  assert.ok(disturbed.every((cue: SoundCue): boolean => cue.volume <= 0.5));
  assert.ok((disturbed[1]?.cooldown ?? 0) >= 5);
  assert.deepEqual(disturbed[0]?.position, { x: 12, z: 30 });
  const flyby: readonly SoundCue[] = cuesForLife(audio, 'bat_flyby', { x: 5, z: 6 });
  assert.deepEqual(flyby.map((cue: SoundCue): string => cue.sound), ['bat_flutter']);
});

void test('each drive fades its active layers and cancels pending samples without a closing hit', (): void => {
  for (const type of ['gate_sun_start', 'gate_lock_start', 'gate_thorn_start', 'gate_sift_start', 'gate_parish_start'] as const) {
    const tickets: SoundTicket[] = [];
    const stops: number[] = [];
    const heard: string[] = [];
    const playback = createLifePlayback(audio, {
      play(cue: SoundCue): void {
        heard.push(cue.sound);
      },
      hold(): SoundTicket {
        const ticket: SoundTicket = createTicket();
        if (tickets.length === 0) ticket.begin((seconds: number): void => { stops.push(seconds); });
        tickets.push(ticket);
        return ticket;
      },
    });
    playback.play([{ type, x: 1, z: 2 }, { type: 'bat-flyby', x: 1, y: 1, z: 2 }]);
    assert.equal(tickets.length, 2);
    assert.deepEqual(stops, []);
    playback.play([{ type: 'gate_stop', x: 1, z: 2 }]);
    assert.ok(tickets.every((ticket: SoundTicket): boolean => ticket.stopped));
    assert.deepEqual(stops, [0.32]);
    playback.stopGate();
    playback.stopGate();
    assert.deepEqual(stops, [0.32, 0.04]);
    assert.deepEqual(heard, ['bat_flutter']);
  }
});

void test('leaving during a swing uses a quick release and ignores the later stop', (): void => {
  const stops: number[] = [];
  const playback = createLifePlayback(audio, {
    play(): void { assert.fail('unexpected one-shot'); },
    hold(): SoundTicket {
      const ticket: SoundTicket = createTicket();
      ticket.begin((seconds: number): void => { stops.push(seconds); });
      return ticket;
    },
  });
  playback.play([{ type: 'gate_sun_start', x: 0, z: 0 }]);
  playback.stopGate();
  playback.play([{ type: 'gate_stop', x: 0, z: 0 }]);
  assert.deepEqual(stops, [0.04, 0.04]);
});
