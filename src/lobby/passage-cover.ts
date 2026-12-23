import type { Timers } from '../backend/backend.ts';
import { within } from '../bounded-wait.ts';
import type { GatePass } from '../title-gate.ts';
import type { Veil } from '../transition.ts';

export const PASSAGE_COVER = { patienceMs: 1100 } as const;

export interface PassageCover {
  close(): Promise<void>;
  during(work: Promise<void>): Promise<void>;
  lift(): Promise<void>;
}

export interface MistParts {
  readonly pass: GatePass;
  readonly veil: Veil;
  readonly colour: string | null;
  readonly share: () => number;
  readonly timers: Timers;
}

export function veiled(veil: Veil, colour: string | null): PassageCover {
  return {
    close: (): Promise<void> => veil.cover(colour),
    during: (work: Promise<void>): Promise<void> => work,
    lift: (): Promise<void> => veil.lift(),
  };
}

export function misted({ pass, veil, colour, share, timers }: MistParts): PassageCover {
  let stormed: boolean = false;
  return {
    close: (): Promise<void> => Promise.resolve(),
    async during(work: Promise<void>): Promise<void> {
      if (await within(work, timers, PASSAGE_COVER.patienceMs)) return;
      stormed = true;
      const closing: Promise<void> = veil.cover(colour);
      veil.progress(share());
      await Promise.all([closing, work]);
    },
    async lift(): Promise<void> {
      await Promise.all([pass.clear(), stormed ? veil.lift() : undefined]);
    },
  };
}
