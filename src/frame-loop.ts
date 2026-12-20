import type { Timers } from './backend/backend.ts';

export const FRAME_LOOP = {
  fallbackMs: 200,
} as const;

function nothing(): void {}

export interface FrameScheduler {
  request(callback: (now: number) => void): void;
}

export interface FrameClock {
  readonly timers: Timers;
  now(): number;
}

export interface FrameLoop {
  rearm(): void;
}

export function runFrames(step: (now: number, firstFallback: boolean) => void, fault: (error: unknown) => void, scheduler: FrameScheduler, clock: FrameClock): FrameLoop {
  let last: number = -Infinity;
  let onTimer: boolean = false;
  let faulted: boolean = false;
  let generation: number = 0;
  let cancelPending: () => void = nothing;
  const arm = (): void => {
    cancelPending();
    generation += 1;
    const mine: number = generation;
    const run = (now: number, timer: boolean): void => {
      if (mine !== generation) return;
      generation += 1;
      cancelPending();
      const firstFallback: boolean = timer && !onTimer;
      onTimer = timer;
      last = Math.max(last, now);
      tick(last, firstFallback);
    };
    cancelPending = clock.timers.after(FRAME_LOOP.fallbackMs, (): void => run(clock.now(), true));
    scheduler.request((now: number): void => run(now, false));
  };
  const tick = (now: number, firstFallback: boolean): void => {
    arm();
    try {
      step(now, firstFallback);
    } catch (error: unknown) {
      if (faulted) return;
      faulted = true;
      fault(error);
    }
  };
  arm();
  return { rearm: arm };
}
