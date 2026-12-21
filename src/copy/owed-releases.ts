import type { Command } from '../../sim/world/command-types.ts';

export interface OwedReleases {
  tried(command: Command, seq: number | null): void;
  heard(ack: number | null): void;
  rerouted(): void;
  owed(): readonly Command[];
  clear(): void;
}

interface Release {
  readonly command: Command;
  readonly seq: number | null;
}

type ReleaseKey = number | 'stop';

const SETS_OFF: ReadonlySet<Command['type']> = new Set<Command['type']>(['move', 'walk', 'skill', 'pickup', 'talk', 'use', 'open', 'travel', 'enter_portal']);

export function createOwedReleases(): OwedReleases {
  const releases: Map<ReleaseKey, Release> = new Map<ReleaseKey, Release>();
  return {
    tried(command: Command, seq: number | null): void {
      if (command.type === 'stop') releases.set('stop', { command, seq });
      else if (command.type !== 'hold') {
        if (seq !== null && SETS_OFF.has(command.type)) releases.delete('stop');
      } else if (command.down) releases.delete(command.slot);
      else releases.set(command.slot, { command, seq });
    },
    heard(ack: number | null): void {
      if (ack === null) return;
      for (const [slot, release] of releases) if (release.seq !== null && release.seq <= ack) releases.delete(slot);
    },
    rerouted(): void {
      for (const [slot, release] of releases) releases.set(slot, { command: release.command, seq: null });
    },
    owed: (): readonly Command[] => [...releases.values()].flatMap((release: Release): Command[] => (release.seq === null ? [release.command] : [])),
    clear: (): void => releases.clear(),
  };
}
