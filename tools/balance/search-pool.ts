import { Worker } from 'node:worker_threads';
import type { FightAll } from './evolve.ts';
import type { Fight } from './search-fight.ts';
import { readFoughtMessage } from './search-job.ts';
import type { FightJob, FightMessage, FoughtMessage } from './search-job.ts';

const WORKER: URL = new URL('./search-worker.ts', import.meta.url);

interface Batch {
  readonly jobs: readonly FightJob[];
  readonly fights: Fight[];
  readonly resolve: (fights: readonly Fight[]) => void;
  readonly reject: (error: Error) => void;
  next: number;
  finished: number;
}

export interface FightThread {
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  on(event: 'message', listener: (value: unknown) => void): unknown;
  postMessage(message: FightMessage, transfer: readonly []): void;
  terminate(): unknown;
}

export interface FightPool {
  readonly fightAll: FightAll;
  readonly close: () => void;
}

function startThread(): FightThread {
  return new Worker(WORKER);
}

export function openPool(size: number, start: () => FightThread = startThread): FightPool {
  let batch: Batch | null = null;
  let stopped: Error | null = null;
  const threads: readonly FightThread[] = Array.from({ length: Math.max(1, size) }, start);
  const stop = (reason: Error): void => {
    if (stopped !== null) return;
    stopped = reason;
    for (const thread of threads) void thread.terminate();
    batch?.reject(reason);
    batch = null;
  };
  const feed = (thread: FightThread): void => {
    const job: FightJob | undefined = batch?.jobs[batch.next];
    if (batch === null || job === undefined) return;
    const message: FightMessage = { index: batch.next, job };
    batch.next += 1;
    thread.postMessage(message, []);
  };
  const take = (thread: FightThread, { index, fight }: FoughtMessage): void => {
    if (batch === null) return;
    batch.fights[index] = fight;
    batch.finished += 1;
    if (batch.finished < batch.jobs.length) {
      feed(thread);
      return;
    }
    const { fights, resolve }: Batch = batch;
    batch = null;
    resolve(fights);
  };
  for (const thread of threads) {
    thread.on('error', stop);
    thread.on('exit', (code: number): void => stop(new Error(`A fight thread stopped with code ${code}`)));
    thread.on('message', (value: unknown): void => {
      try {
        take(thread, readFoughtMessage(value));
      } catch (error) {
        stop(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
  return {
    close: (): void => stop(new Error('The fight pool is closed')),
    fightAll: (jobs: readonly FightJob[]): Promise<readonly Fight[]> => new Promise((resolve: (fights: readonly Fight[]) => void, reject: (error: Error) => void): void => {
      if (stopped !== null) {
        reject(stopped);
        return;
      }
      if (batch !== null) {
        reject(new Error('A batch of fights is still running'));
        return;
      }
      if (jobs.length === 0) {
        resolve([]);
        return;
      }
      batch = { jobs, fights: [], resolve, reject, next: 0, finished: 0 };
      for (const thread of threads) feed(thread);
    }),
  };
}
