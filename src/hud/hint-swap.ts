import type { Timers } from '../backend/backend.ts';

export const HINT_SWAP = {
  outMs: 420,
  finishMs: 520,
} as const;

export interface HintFace<H> {
  fill(hint: H): void;
  show(shown: boolean): void;
  showing(): boolean;
  finish(): void;
}

export interface HintSwap<H> {
  show(hint: H): void;
  hide(finished?: boolean): void;
  busy(): boolean;
}

export function createHintSwap<H>(face: HintFace<H>, timers: Timers): HintSwap<H> {
  let cancel: (() => void) | null = null;
  let next: { readonly hint: H } | null = null;

  const wait = (ms: number, then: () => void): void => {
    cancel = timers.after(ms, (): void => {
      cancel = null;
      then();
    });
  };

  const enter = (): void => {
    if (next === null) return;
    face.fill(next.hint);
    next = null;
    face.show(true);
  };

  const leave = (): void => {
    face.show(false);
    wait(HINT_SWAP.outMs, enter);
  };

  return {
    show(hint: H): void {
      next = { hint };
      if (cancel !== null) return;
      if (face.showing()) leave();
      else enter();
    },
    hide(finished: boolean = false): void {
      next = null;
      if (cancel !== null || !face.showing()) return;
      if (!finished) {
        leave();
        return;
      }
      face.finish();
      wait(HINT_SWAP.finishMs, leave);
    },
    busy(): boolean {
      return cancel !== null;
    },
  };
}
