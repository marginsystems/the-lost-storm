import type { Work } from '../../sim/work.ts';
import { BOUNDED_WAIT, nextFrameWithin } from '../bounded-wait.ts';
import { createBrowserFrames, createBrowserTimers } from '../browser-timers.ts';

export const PACED_WORK = {
  frameBudgetMs: 6,
  gpuHoldMs: 1500,
  warmHoldMs: 160,
  slowStepMs: 60,
  warmBudgetMs: 500,
  viewBudgetMs: 4000,
  coveredBudgetMs: 12_000,
} as const;

export interface FramePacer {
  now(): number;
  next(): Promise<void>;
  readonly nextBehind?: () => Promise<boolean>;
  readonly unheld?: FramePacer;
}

export interface GpuPacer extends FramePacer {
  caughtUp(): boolean;
}

export type FrameBudget = () => number;

export interface WarmPace {
  readonly hurried: () => boolean;
  readonly yielding: () => boolean;
}

const never = (): boolean => false;

export const STEADY_PACE: WarmPace = { hurried: never, yielding: never };

export interface CostLimit<T> {
  readonly perFrame: number;
  cost(item: T): number;
}

export function browserPacer(): FramePacer {
  return {
    now(): number {
      return performance.now();
    },
    next(): Promise<void> {
      return nextFrameWithin(createBrowserFrames(), createBrowserTimers(), BOUNDED_WAIT.frameMs);
    },
  };
}

export function heldWhile(pacer: FramePacer, held: () => boolean): FramePacer {
  return {
    now(): number {
      return pacer.now();
    },
    next(): Promise<void> {
      return new Promise<void>((resolve: () => void): void => {
        const tick = (): void => {
          void pacer.next().then((): void => (held() ? tick() : resolve()));
        };
        tick();
      });
    },
  };
}

export function rested(pacer: FramePacer, restMs: number, resting: () => boolean): FramePacer {
  return {
    now(): number {
      return pacer.now();
    },
    async next(): Promise<void> {
      await pacer.next();
      if (!resting()) return;
      const since: number = pacer.now();
      await heldWhile(pacer.unheld ?? pacer, (): boolean => resting() && pacer.now() - since < restMs).next();
    },
  };
}

export interface GpuWork {
  mark(): number;
  finished(ticket: number): boolean;
}

function paceFences(pacer: FramePacer, gpu: GpuWork, holdMs: number, budget: FrameBudget, paused: () => boolean, yielding: () => boolean = never, trails: () => boolean = never): GpuPacer {
  let waited: number = 0;
  let last: number | null = null;
  const unheld: FramePacer = heldWhile(pacer, paused);
  const waitFor = (ticket: number): Promise<void> => {
    if (waited >= budget()) return heldWhile(pacer, (): boolean => paused() || yielding()).next();
    let previous: number = pacer.now();
    let elapsed: number = 0;
    let waiting: boolean = false;
    return heldWhile(pacer, (): boolean => {
      const now: number = pacer.now();
      const frame: number = now - previous;
      previous = now;
      if (paused()) return true;
      elapsed += frame;
      if (waiting) waited += frame;
      waiting = !gpu.finished(ticket) && waited < budget() && elapsed < holdMs;
      return waiting || (elapsed >= PACED_WORK.slowStepMs && yielding());
    }).next();
  };
  return {
    unheld,
    caughtUp(): boolean {
      return last !== null && gpu.finished(last);
    },
    now(): number {
      return pacer.now();
    },
    next(): Promise<void> {
      last = gpu.mark();
      return waitFor(last);
    },
    nextBehind: async (): Promise<boolean> => {
      const before: number | null = trails() ? last : null;
      last = gpu.mark();
      await waitFor(before ?? last);
      return before !== null;
    },
  };
}

export function gpuPaced(pacer: FramePacer, gpu: GpuWork, holdMs: number = PACED_WORK.gpuHoldMs): GpuPacer {
  return paceFences(pacer, gpu, holdMs, (): number => Infinity, never);
}

export function idleGpuPacer(pacer: FramePacer, gpu: GpuWork, paused: () => boolean): FramePacer {
  const pace: GpuPacer = paceFences(pacer, gpu, PACED_WORK.gpuHoldMs, (): number => Infinity, paused);
  const unheld: FramePacer = pace.unheld ?? heldWhile(pacer, paused);
  const waitForIdle = (): Promise<void> => paused() ? unheld.next().then(waitForIdle) : pace.next();
  return {
    unheld,
    now: (): number => pacer.now(),
    next: waitForIdle,
  };
}

export function warmupPacer(pacer: FramePacer, gpu: GpuWork, paused: () => boolean = never, budget: number = PACED_WORK.warmBudgetMs): GpuPacer {
  return paceFences(pacer, gpu, PACED_WORK.warmHoldMs, (): number => budget, paused);
}

export interface CoverPace {
  readonly pacer: GpuPacer;
  readonly budget: FrameBudget;
}

export function coverPace(pacer: FramePacer, gpu: GpuWork, covered: () => boolean, paused: () => boolean = never, yielding: () => boolean = never): CoverPace {
  const warming: GpuPacer = paceFences(pacer, gpu, PACED_WORK.gpuHoldMs, (): number => (covered() ? PACED_WORK.coveredBudgetMs : PACED_WORK.viewBudgetMs), paused, yielding, covered);
  return { pacer: warming, budget: (): number => (covered() && warming.caughtUp() ? PACED_WORK.frameBudgetMs : 0) };
}

export function stepPaced(work: Work, pacer: FramePacer, budgetMs: number, live: () => boolean): Promise<void> {
  const run = async (): Promise<void> => {
    if (!live()) return;
    const started: number = pacer.now();
    let done: boolean = work.next().done === true;
    while (!done && pacer.now() - started < budgetMs) done = work.next().done === true;
    if (done) return;
    await pacer.next();
    await run();
  };
  return run();
}

export type LatestPaced = (work: Work) => Promise<void>;

export function latestPaced(pacer: FramePacer, budgetMs: number): LatestPaced {
  let generation: number = 0;
  return (work: Work): Promise<void> => {
    generation += 1;
    const mine: number = generation;
    return stepPaced(work, pacer, budgetMs, (): boolean => mine === generation);
  };
}

export function workPaced<T>(items: readonly T[], work: (item: T) => void, pacer: FramePacer, budget: number | FrameBudget = PACED_WORK.frameBudgetMs, limit: CostLimit<T> | null = null, active: () => boolean = (): boolean => true, blocked: () => boolean = never): Promise<void> {
  const run = async (from: number): Promise<void> => {
    if (!active()) return;
    const budgetMs: number = typeof budget === 'number' ? budget : budget();
    const started: number = pacer.now();
    let index: number = from;
    let spent: number = 0;
    while (index < items.length) {
      if (blocked()) break;
      const item: T | undefined = items[index];
      const cost: number = item === undefined || limit === null ? 0 : limit.cost(item);
      if (index !== from && (pacer.now() - started >= budgetMs || (limit !== null && spent + cost > limit.perFrame))) break;
      if (item !== undefined) work(item);
      spent += cost;
      index += 1;
    }
    if (index >= items.length) return;
    await pacer.next();
    await run(index);
  };
  return run(0);
}

export function framesOf<T>(items: readonly T[], limit: CostLimit<T>): T[][] {
  const frames: T[][] = [];
  let current: T[] = [];
  let spent: number = 0;
  for (const item of items) {
    const cost: number = limit.cost(item);
    if (current.length > 0 && spent + cost > limit.perFrame) {
      frames.push(current);
      current = [];
      spent = 0;
    }
    current.push(item);
    spent += cost;
  }
  if (current.length > 0) frames.push(current);
  return frames;
}

export interface TurnGate {
  turn(): Promise<void>;
  hurry<T>(work: Promise<T>): Promise<T>;
}

export const OPEN_GATE: TurnGate = {
  turn: (): Promise<void> => Promise.resolve(),
  hurry: <T>(work: Promise<T>): Promise<T> => work,
};

export function turnGate(pacer: FramePacer, budgetMs: number = PACED_WORK.frameBudgetMs): TurnGate {
  let started: number = pacer.now();
  let last: Promise<void> = Promise.resolve();
  let hurrying: number = 0;
  const waiters: Set<() => void> = new Set<() => void>();
  const afterFrame = async (resolve: () => void): Promise<void> => {
    await pacer.next();
    waiters.delete(resolve);
    resolve();
  };
  const nextFrameOrHurry = (): Promise<void> =>
    new Promise<void>((resolve: () => void): void => {
      waiters.add(resolve);
      void afterFrame(resolve);
    });
  const hurried = async (work: Promise<unknown>): Promise<void> => {
    await Promise.allSettled([work]);
    hurrying -= 1;
  };
  const wait = async (): Promise<void> => {
    if (hurrying > 0 || pacer.now() - started < budgetMs) return;
    await nextFrameOrHurry();
    started = pacer.now();
  };
  return {
    turn(): Promise<void> {
      const mine: Promise<void> = last.then(wait, wait);
      last = mine;
      return mine;
    },
    hurry<T>(work: Promise<T>): Promise<T> {
      hurrying += 1;
      for (const release of waiters) release();
      waiters.clear();
      void hurried(work);
      return work;
    },
  };
}

export async function eachInTurn<T, R>(items: readonly T[], gate: TurnGate, work: (item: T) => R): Promise<R[]> {
  const done: R[] = [];
  const step = async (index: number): Promise<void> => {
    const item: T | undefined = items[index];
    if (index >= items.length || item === undefined) return;
    await gate.turn();
    done.push(work(item));
    await step(index + 1);
  };
  await step(0);
  return done;
}
