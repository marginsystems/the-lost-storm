import type { VoiceChannel } from '../backend/live-protocol.ts';

export const VOICE_SESSION = {
  returnMs: 10000,
} as const;

export interface VoiceReach {
  readonly playing: boolean;
  readonly linked: boolean;
  readonly party: boolean;
  readonly nearby: boolean;
}

export type VoiceStep = 'same' | 'lost' | 'live' | 'off';

export interface VoiceSession {
  wanted(): VoiceChannel | null;
  live(): VoiceChannel | null;
  choose(channel: VoiceChannel | null): void;
  opened(): VoiceStep;
  lost(): VoiceStep;
  frame(reach: VoiceReach, at: number): VoiceStep;
}

export function createVoiceSession(): VoiceSession {
  let wanted: VoiceChannel | null = null;
  let audio: boolean = false;
  let away: boolean = false;
  let linkedAt: number | null = null;

  const lost = (): VoiceStep => {
    if (wanted === null || away) return 'same';
    away = true;
    linkedAt = null;
    return 'lost';
  };

  return {
    wanted: (): VoiceChannel | null => wanted,
    live: (): VoiceChannel | null => (audio && !away ? wanted : null),
    choose(channel: VoiceChannel | null): void {
      wanted = channel;
      audio = false;
      away = false;
      linkedAt = null;
    },
    opened(): VoiceStep {
      if (wanted === null) return 'same';
      audio = true;
      return away ? 'same' : 'live';
    },
    lost,
    frame(reach: VoiceReach, at: number): VoiceStep {
      if (wanted === null) return 'same';
      if (!reach.playing) return 'off';
      const reached: boolean = wanted === 'party' ? reach.party : reach.nearby;
      if (!away) {
        if (reached) return 'same';
        return reach.linked ? 'off' : lost();
      }
      if (reached) {
        away = false;
        return audio ? 'live' : 'same';
      }
      if (!reach.linked) {
        linkedAt = null;
        return 'same';
      }
      linkedAt ??= at;
      return at - linkedAt < VOICE_SESSION.returnMs ? 'same' : 'off';
    },
  };
}
