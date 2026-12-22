import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FramePacer, GpuPacer, GpuWork } from './paced-work.ts';
import { PACED_WORK, warmupPacer, workPaced } from './paced-work.ts';

const FRAME_MS: number = 16;

interface Clock extends FramePacer {
  frames(): number;
}

function clock(): Clock {
  let frames: number = 0;
  return {
    frames: (): number => frames,
    now: (): number => frames * FRAME_MS,
    next(): Promise<void> {
      frames += 1;
      return Promise.resolve();
    },
  };
}

function gpuBehindBy(timer: Clock, frames: () => number): GpuWork {
  return { mark: (): number => timer.frames() + frames(), finished: (ticket: number): boolean => timer.frames() >= ticket };
}

void test('a warm-up has not caught up before its first frame, and has once the graphics card finishes that frame', async (): Promise<void> => {
  const timer: Clock = clock();
  const warm: GpuPacer = warmupPacer(timer, gpuBehindBy(timer, (): number => 2));
  assert.equal(warm.caughtUp(), false);
  await warm.next();
  assert.equal(warm.caughtUp(), true);
});

void test('a graphics card slower than one wait leaves the warm-up behind until it finishes', async (): Promise<void> => {
  const timer: Clock = clock();
  const slow: number = Math.ceil(PACED_WORK.warmHoldMs / FRAME_MS) + 5;
  const warm: GpuPacer = warmupPacer(timer, gpuBehindBy(timer, (): number => slow));
  await warm.next();
  assert.equal(warm.caughtUp(), false);
  while (timer.frames() < slow) void timer.next();
  assert.equal(warm.caughtUp(), true);
});

void test('a graphics card that never answers holds a covered warm-up no longer than its budget and is still counted as behind', async (): Promise<void> => {
  const timer: Clock = clock();
  const gpu: GpuWork = { mark: (): number => 1, finished: (): boolean => false };
  const warm: GpuPacer = warmupPacer(timer, gpu, (): boolean => false, PACED_WORK.coveredBudgetMs);
  const items: readonly number[] = Array.from({ length: 200 }, (_: unknown, index: number): number => index);
  await workPaced(items, (): void => undefined, warm, (): number => (warm.caughtUp() ? PACED_WORK.frameBudgetMs : 0));
  const extra: number = timer.now() - (items.length - 1) * FRAME_MS;
  assert.ok(extra >= PACED_WORK.coveredBudgetMs && extra < PACED_WORK.coveredBudgetMs + FRAME_MS);
  assert.equal(warm.caughtUp(), false);
});

void test('work waits for a graphics card that is behind and shares a frame once it has caught up', async (): Promise<void> => {
  const timer: Clock = clock();
  let behind: number = Math.ceil(PACED_WORK.warmHoldMs / FRAME_MS) + 1;
  const warm: GpuPacer = warmupPacer(timer, gpuBehindBy(timer, (): number => behind));
  const at: number[] = [];
  await workPaced([0, 1, 2, 3, 4], (item: number): void => {
    at.push(timer.frames());
    if (item === 1) behind = 1;
  }, warm, (): number => (warm.caughtUp() ? PACED_WORK.frameBudgetMs : 0));
  assert.equal(at[0], 0);
  assert.notEqual(at[1], at[0]);
  assert.notEqual(at[2], at[1]);
  assert.equal(at[3], at[2]);
  assert.equal(at[4], at[2]);
});
