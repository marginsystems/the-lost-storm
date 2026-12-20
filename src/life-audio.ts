import { cuesForLife } from '../sim/audio.ts';
import { HELD, type CuePlayer, type SoundTicket } from './audio/held.ts';
import type { AudioDef, LifeSoundEvent } from '../sim/content/audio.ts';
import type { Vec2 } from '../sim/math.ts';
import type { LifeEvent } from './render/life-view.ts';

export interface LifeSound {
  readonly event: LifeSoundEvent | 'gate_stop';
  readonly at: Vec2;
}

const GATE_RELEASE_SECONDS: number = 0.32;
const SOUND_OF: Readonly<Record<LifeEvent['type'], LifeSound['event']>> = { 'bats-disturbed': 'bats_disturbed', 'bat-flyby': 'bat_flyby', 'lid-opened': 'lid_opened', 'lid-closed': 'lid_closed', gate_thorn_start: 'gate_thorn_start', gate_sun_start: 'gate_sun_start', gate_lock_start: 'gate_lock_start', gate_sift_start: 'gate_sift_start', gate_parish_start: 'gate_parish_start', crusher_grind:'crusher_grind', crusher_break:'crusher_break', crusher_spill:'crusher_spill', forge_lift: 'forge_lift', forge_drop: 'forge_drop', forge_hit: 'forge_hit', rim_bell: 'rim_bell', rim_gears: 'rim_gears', rim_canvas: 'rim_canvas', mill_pump: 'mill_pump', mill_creak: 'mill_creak', mill_lap: 'mill_lap', mill_rush: 'mill_rush', gate_stop: 'gate_stop' };

export function lifeSounds(events: readonly LifeEvent[]): readonly LifeSound[] {
  return events.map((event: LifeEvent): LifeSound => ({ event: SOUND_OF[event.type], at: { x: event.x, z: event.z } }));
}

export interface LifePlayback {
  play(events: readonly LifeEvent[]): void;
  stopGate(): void;
}

export function createLifePlayback(audio: AudioDef, player: CuePlayer): LifePlayback {
  const moving: SoundTicket[] = [];
  function stopGate(): void {
    for (const ticket of moving) ticket.stop(HELD.fadeSeconds);
    moving.length = 0;
  }
  return {
    stopGate,
    play(events: readonly LifeEvent[]): void {
      for (const sound of lifeSounds(events)) {
        const gate: boolean = sound.event.startsWith('gate_');
        if (sound.event === 'gate_stop') {
          for (const ticket of moving) ticket.stop(GATE_RELEASE_SECONDS);
          continue;
        }
        if (gate) stopGate();
        for (const cue of cuesForLife(audio, sound.event, sound.at)) {
          if (gate) {
            const ticket: SoundTicket | null = player.hold(cue);
            if (ticket) moving.push(ticket);
          } else player.play(cue);
        }
      }
    },
  };
}
