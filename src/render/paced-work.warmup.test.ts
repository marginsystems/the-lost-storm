import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PACED_WORK, warmupPacer, workPaced, type FramePacer, type GpuWork } from './paced-work.ts';

const FRAME_MS: number = 16;
const SLICES: number = 160;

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

void test('an unresponsive GPU costs one shared wait across all warm-up slices and a new zone gets its own budget', async (): Promise<void> => {
  const timer: Clock = clock();
  const gpu: GpuWork = { mark: (): number => timer.frames(), finished: (): boolean => false };
  const warm: FramePacer = warmupPacer(timer, gpu);
  const slice = async (left: number): Promise<void> => {
    const before: number = timer.frames();
    await warm.next();
    assert.ok(timer.frames() > before);
    assert.ok((timer.frames() - before) * FRAME_MS < PACED_WORK.warmHoldMs + FRAME_MS);
    if (left > 1) await slice(left - 1);
  };
  await slice(SLICES);
  const extra: number = timer.now() - SLICES * FRAME_MS;
  assert.ok(extra >= PACED_WORK.warmBudgetMs && extra < PACED_WORK.warmBudgetMs + FRAME_MS);
  const before: number = timer.frames();
  await warmupPacer(timer, gpu).next();
  assert.ok(timer.frames() > before + 1);
});

void test('ordinary frame yields leave the budget available for a later slow upload and its recovery', async (): Promise<void> => {
  const timer: Clock = clock();
  let delay: number = 1;
  const gpu: GpuWork = {
    mark: (): number => timer.frames() + delay,
    finished: (ticket: number): boolean => timer.frames() >= ticket,
  };
  const warm: FramePacer = warmupPacer(timer, gpu);
  await workPaced(Array.from({ length: SLICES + 1 }, (_: unknown, i: number): number => i), (): void => undefined, warm, 0);
  assert.equal(timer.frames(), SLICES);
  delay = 5;
  await warm.next();
  assert.equal(timer.frames(), SLICES + 5);
  delay = 1;
  await warm.next();
  assert.equal(timer.frames(), SLICES + 6);
});

void test('steering the lobby partway through a fence wait spends neither the slice limit nor the shared budget', async (): Promise<void> => {
  const timer: Clock = clock();
  const steeringFrames: number = Math.ceil(PACED_WORK.warmBudgetMs / FRAME_MS) + 2;
  const sliceFrames: number = Math.ceil(PACED_WORK.warmHoldMs / FRAME_MS);
  const gpu: GpuWork = { mark: (): number => timer.frames(), finished: (): boolean => false };
  const warm: FramePacer = warmupPacer(timer, gpu, (): boolean => timer.frames() > 1 && timer.frames() <= steeringFrames + 1);
  await warm.next();
  assert.equal(timer.frames(), steeringFrames + sliceFrames);
  await warm.next();
  assert.equal(timer.frames(), steeringFrames + 2 * sliceFrames);
});
