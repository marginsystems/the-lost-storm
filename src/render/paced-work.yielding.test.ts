import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CoverPace, FramePacer, GpuWork } from './paced-work.ts';
import { coverPace, PACED_WORK, workPaced } from './paced-work.ts';

const FRAME_MS: number = 16;
const STEPS: readonly number[] = [0, 1, 2, 3, 4, 5];

interface Clock extends FramePacer {
  readonly frames: () => number;
}

function clock(until: number, arrived: () => void): Clock {
  let frames: number = 0;
  return {
    frames: (): number => frames,
    now: (): number => frames * FRAME_MS,
    next(): Promise<void> {
      frames += 1;
      if (frames === until) arrived();
      return Promise.resolve();
    },
  };
}

function gpuBehindBy(timer: Clock, frames: number): GpuWork {
  return { mark: (): number => timer.frames() + frames, finished: (ticket: number): boolean => timer.frames() >= ticket };
}

async function stepsWhileMoving(behindFrames: number, movingFrames: number): Promise<{ readonly before: number; readonly all: number }> {
  let moving: boolean = true;
  let before: number = 0;
  let all: number = 0;
  const timer: Clock = clock(movingFrames, (): void => {
    moving = false;
  });
  const { pacer }: CoverPace = coverPace(timer, gpuBehindBy(timer, behindFrames), (): boolean => !moving, undefined, (): boolean => moving);
  const step = (): void => {
    if (moving) before += 1;
    all += 1;
  };
  await workPaced(STEPS, step, pacer, 0);
  return { before, all };
}

void test('after a step that stalls the graphics card, the rest waits until nothing moves in view any more', async (): Promise<void> => {
  const stallFrames: number = Math.ceil(PACED_WORK.slowStepMs / FRAME_MS) + 1;
  const { before, all } = await stepsWhileMoving(stallFrames, 100);
  assert.equal(before, 1);
  assert.equal(all, STEPS.length);
});

void test('steps the graphics card answers at once go on while something moves', async (): Promise<void> => {
  const { before } = await stepsWhileMoving(1, 100);
  assert.equal(before, STEPS.length);
});
