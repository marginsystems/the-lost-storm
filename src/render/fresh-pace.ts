export const FRESH_PACE = {
  first: 4,
  most: 64,
  mostNew: 8,
  easyMs: 34,
  heavyMs: 60,
} as const;

export interface FreshPace {
  readonly allowed: number;
  learn(brought: number, waitedMs: number): void;
}

export function createFreshPace(most: number = FRESH_PACE.most): FreshPace {
  let allowed: number = FRESH_PACE.first;
  return {
    get allowed(): number {
      return allowed;
    },
    learn(brought: number, waitedMs: number): void {
      if (brought === 0) return;
      if (waitedMs >= FRESH_PACE.heavyMs) allowed = Math.max(1, Math.floor(allowed / 2));
      else if (waitedMs <= FRESH_PACE.easyMs && brought * 2 >= allowed) allowed = Math.min(most, allowed * 2);
    },
  };
}
