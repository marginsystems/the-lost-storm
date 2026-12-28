export const FRAME_PACE = {
  earlyMs: 4,
  minStep: 0.78,
  pairedMinStep: 0.65,
  pairToleranceMs: 1,
  roundingMs: 1e-6,
} as const;

export interface FramePace {
  due(now: number): boolean;
  setRate(fps: number | null): void;
}

export function createFramePace(initial: number | null): FramePace {
  let interval: number | null = initial === null || !(initial > 0) ? null : 1000 / initial;
  let next: number | null = null;
  let last: number = Number.NEGATIVE_INFINITY;
  let prior: number | null = null;
  return {
    due(now: number): boolean {
      if (interval === null) return true;
      if (next === null || now - next > interval) {
        next = now + interval;
        prior = null;
        last = now;
        return true;
      }
      const slack: number = Math.max(FRAME_PACE.earlyMs, interval * (1 - FRAME_PACE.minStep));
      const onPace: boolean = prior !== null && now - prior >= 2 * interval - FRAME_PACE.pairToleranceMs;
      const minStep: number = onPace ? FRAME_PACE.pairedMinStep : FRAME_PACE.minStep;
      const dueAt: number = next - slack - (onPace ? FRAME_PACE.roundingMs : 0);
      if (now < dueAt || now - last < interval * minStep) return false;
      prior = last;
      last = now;
      next = Math.max(next + interval, now + interval - FRAME_PACE.earlyMs);
      return true;
    },
    setRate(fps: number | null): void {
      const wanted: number | null = fps === null || !(fps > 0) ? null : 1000 / fps;
      if (wanted === interval) return;
      interval = wanted;
      next = null;
    },
  };
}
