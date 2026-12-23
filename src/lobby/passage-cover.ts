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

export interface Crossing {
  readonly passed: Promise<void>;
}

export interface MistParts {
  readonly pass: GatePass;
  readonly passed: Promise<void>;
  readonly veil: Veil;
  readonly colour: string | null;
  readonly share: () => number;
  readonly timers: Timers;
}

export async function startCrossing(pass: GatePass | undefined): Promise<Crossing> {
  if (pass === undefined) return { passed: Promise.resolve() };
  await pass.opened;
  let passed: Promise<void> = Promise.resolve();
  await new Promise<void>((closing: () => void): void => {
    passed = pass.cross(closing);
    void passed.then(closing);
  });
  return { passed };
}

export function veiled(veil: Veil, colour: string | null): PassageCover {
  return {
    close: (): Promise<void> => veil.cover(colour),
    during: (work: Promise<void>): Promise<void> => work,
    lift: (): Promise<void> => veil.lift(),
  };
}

export function misted({ pass, passed, veil, colour, share, timers }: MistParts): PassageCover {
  let stormed: boolean = false;
  return {
    close: (): Promise<void> => Promise.resolve(),
    async during(work: Promise<void>): Promise<void> {
      await passed;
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
