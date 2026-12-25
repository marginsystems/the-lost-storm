export interface RestClock {
  after(ms: number, act: () => void): number;
  cancel(id: number): void;
}

export interface TreeRest {
  soon(): void;
  wake(): void;
}

const PAGE_CLOCK: RestClock = {
  after: (ms: number, act: () => void): number => window.setTimeout(act, ms),
  cancel: (id: number): void => window.clearTimeout(id),
};

export function createTreeRest(delayMs: number, rest: () => void, clock: RestClock = PAGE_CLOCK): TreeRest {
  let waiting: number | null = null;
  const wake = (): void => {
    if (waiting !== null) clock.cancel(waiting);
    waiting = null;
  };
  return {
    wake,
    soon(): void {
      wake();
      waiting = clock.after(delayMs, (): void => {
        waiting = null;
        rest();
      });
    },
  };
}
