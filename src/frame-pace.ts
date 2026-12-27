export const FRAME_PACE = {
  earlyMs: 4,
  minStep: 0.78,
} as const;

export interface FramePace {
  due(now: number): boolean;
  setRate(fps: number | null): void;
}

export function createFramePace(initial: number | null): FramePace {
  let interval: number | null = initial === null || !(initial > 0) ? null : 1000 / initial;
  let next: number | null = null;
  let last: number = Number.NEGATIVE_INFINITY;
  return {
    due(now: number): boolean {
      if (interval === null) return true;
      if (next === null || now - next > interval) {
        next = now + interval;
        last = now;
        return true;
      }
      const slack: number = Math.max(FRAME_PACE.earlyMs, interval * (1 - FRAME_PACE.minStep));
      if (now < next - slack || now - last < interval * FRAME_PACE.minStep) return false;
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
