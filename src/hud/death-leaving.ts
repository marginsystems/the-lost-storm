import type { RespawnChoice } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';

export const DEATH_LEAVING = {
  closeMs: 260,
  patienceMs: 5000,
} as const;

export interface DeathLeavingDeps {
  readonly timers: Timers;
  readonly send: (choice: RespawnChoice) => void;
  readonly show: (chosen: RespawnChoice | null) => void;
}

export interface DeathLeaving {
  choose(choice: RespawnChoice): void;
  arrived(): void;
}

function nothing(): void {
  return undefined;
}

export function createDeathLeaving({ timers, send, show }: DeathLeavingDeps): DeathLeaving {
  let chosen: RespawnChoice | null = null;
  let cancel: () => void = nothing;

  const reopen = (): void => {
    chosen = null;
    show(null);
  };

  return {
    choose(choice: RespawnChoice): void {
      if (chosen !== null) return;
      chosen = choice;
      show(choice);
      cancel = timers.after(DEATH_LEAVING.closeMs, (): void => {
        cancel = timers.after(DEATH_LEAVING.patienceMs, reopen);
        send(choice);
      });
    },
    arrived(): void {
      cancel();
      chosen = null;
    },
  };
}
