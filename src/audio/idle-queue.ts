import type { BufferCache } from './cache.ts';

export type IdleSchedule = (work: () => void) => void;

export interface IdleQueue<T> {
  add(item: T): void;
  pending(): number;
}

export function createIdleQueue<T>(work: (item: T) => void, done: (item: T) => boolean, schedule: IdleSchedule): IdleQueue<T> {
  const queue: T[] = [];
  let scheduled: boolean = false;
  const step = (): void => {
    try {
      while (queue.length > 0) {
        const item: T | undefined = queue.shift();
        if (item === undefined || done(item)) continue;
        work(item);
        break;
      }
    } finally {
      scheduled = queue.length > 0;
      if (scheduled) schedule(step);
    }
  };
  return {
    add(item: T): void {
      if (done(item) || queue.includes(item)) return;
      queue.push(item);
      if (scheduled) return;
      scheduled = true;
      schedule(step);
    },
    pending(): number {
      return queue.length;
    },
  };
}

export function createCachedIdleQueue<T>(cache: BufferCache<T>, work: (item: T) => void, done: (item: T) => boolean, schedule: IdleSchedule): IdleQueue<string> {
  return createIdleQueue<string>(
    (path: string): void => {
      const item: T | undefined = cache.peek(path);
      if (item !== undefined) work(item);
    },
    (path: string): boolean => {
      const item: T | undefined = cache.peek(path);
      return item === undefined || done(item);
    },
    schedule,
  );
}
