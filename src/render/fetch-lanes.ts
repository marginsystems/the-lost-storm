export const FETCH_LANES = {
  backgroundAtOnce: 4,
} as const;

export type FetchLane = 'foreground' | 'background';

export interface FetchLanes {
  run<T>(lane: FetchLane, key: string, start: () => Promise<T>): Promise<T>;
  promote(key: string): void;
  busy(): LaneCounts;
}

export interface LaneCounts {
  readonly foreground: number;
  readonly background: number;
  readonly queued: number;
}

interface Queued {
  readonly key: string;
  readonly begin: (lane: FetchLane) => void;
}

export function createFetchLanes(backgroundAtOnce: number): FetchLanes {
  let foreground: number = 0;
  let background: number = 0;
  const queue: Queued[] = [];
  const pump = (): void => {
    if (foreground > 0 || background >= backgroundAtOnce) return;
    const next: Queued | undefined = queue.shift();
    if (next === undefined) return;
    next.begin('background');
    pump();
  };
  const track = <T>(lane: FetchLane, start: () => Promise<T>): Promise<T> => {
    if (lane === 'foreground') foreground += 1;
    else background += 1;
    const settle = (): void => {
      if (lane === 'foreground') foreground -= 1;
      else background -= 1;
      pump();
    };
    const work: Promise<T> = new Promise<T>((resolve: (value: T | PromiseLike<T>) => void): void => {
      resolve(start());
    });
    void work.then(settle, settle);
    return work;
  };
  return {
    run<T>(lane: FetchLane, key: string, start: () => Promise<T>): Promise<T> {
      if (lane === 'foreground') return track('foreground', start);
      return new Promise<T>((resolve: (value: T) => void, reject: (reason: unknown) => void): void => {
        queue.push({
          key,
          begin: (as: FetchLane): void => {
            track(as, start).then(resolve, reject);
          },
        });
        pump();
      });
    },
    promote(key: string): void {
      const wanted: readonly Queued[] = queue.filter((queued: Queued): boolean => queued.key === key);
      for (const queued of wanted) queue.splice(queue.indexOf(queued), 1);
      for (const queued of wanted) queued.begin('foreground');
    },
    busy(): LaneCounts {
      return { foreground, background, queued: queue.length };
    },
  };
}
