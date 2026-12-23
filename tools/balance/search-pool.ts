import { Worker } from 'node:worker_threads';
import type { FightAll } from './evolve.ts';
import type { Fight } from './search-fight.ts';
import { readFight } from './search-job.ts';
import type { FightJob } from './search-job.ts';

const WORKER: URL = new URL('./search-worker.ts', import.meta.url);

interface Asked {
  readonly job: FightJob;
  readonly resolve: (fight: Fight) => void;
  readonly reject: (error: Error) => void;
}

export interface FightThread {
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'exit', listener: (code: number) => void): unknown;
  on(event: 'message', listener: (value: unknown) => void): unknown;
  postMessage(job: FightJob, transfer: readonly []): void;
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
  let stopped: Error | null = null;
  const waiting: Asked[] = [];
  const playing: Map<FightThread, Asked | null> = new Map<FightThread, Asked | null>(Array.from({ length: Math.max(1, size) }, (): [FightThread, null] => [start(), null]));
  const stop = (reason: Error): void => {
    if (stopped !== null) return;
    stopped = reason;
    for (const [thread, asked] of playing) {
      void thread.terminate();
      asked?.reject(reason);
    }
    for (const asked of waiting.splice(0)) asked.reject(reason);
  };
  const feed = (thread: FightThread): void => {
    const asked: Asked | null = waiting.shift() ?? null;
    playing.set(thread, asked);
    if (asked !== null) thread.postMessage(asked.job, []);
  };
  for (const thread of playing.keys()) {
    thread.on('error', stop);
    thread.on('exit', (code: number): void => stop(new Error(`A fight thread stopped with code ${code}`)));
    thread.on('message', (value: unknown): void => {
      try {
        playing.get(thread)?.resolve(readFight(value));
        feed(thread);
      } catch (error) {
        stop(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
  const ask = (job: FightJob): Promise<Fight> => new Promise((resolve: (fight: Fight) => void, reject: (error: Error) => void): void => {
    if (stopped === null) waiting.push({ job, resolve, reject });
    else reject(stopped);
  });
  return {
    close: (): void => stop(new Error('The fight pool is closed')),
    fightAll: (jobs: readonly FightJob[]): Promise<readonly Fight[]> => {
      const fights: Promise<readonly Fight[]> = Promise.all(jobs.map(ask));
      for (const [thread, asked] of playing) if (asked === null) feed(thread);
      return fights;
    },
  };
}
