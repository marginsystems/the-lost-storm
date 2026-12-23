import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CoverPace, FramePacer, GpuWork } from './paced-work.ts';
import { coverPace, PACED_WORK, workPaced } from './paced-work.ts';

const FRAME_MS: number = 16;

function clock(): FramePacer {
  let frames: number = 0;
  return {
    now: (): number => frames * FRAME_MS,
    next(): Promise<void> {
      frames += 1;
      return Promise.resolve();
    },
  };
}

async function framesFor(pace: CoverPace, timer: FramePacer, steps: number): Promise<number> {
  const from: number = timer.now();
  await workPaced(Array.from({ length: steps + 1 }, (_: unknown, step: number): number => step), (): void => undefined, pace.pacer, 0);
  return Math.round((timer.now() - from) / FRAME_MS);
}

void test('work in view stays at one step a frame, and fills the frame once a cover hides it', async (): Promise<void> => {
  const timer: FramePacer = clock();
  const gpu: GpuWork = { mark: (): number => 0, finished: (): boolean => true };
  let covered: boolean = false;
  const { pacer, budget }: CoverPace = coverPace(timer, gpu, (): boolean => covered);
  await pacer.next();
  assert.equal(budget(), 0);
  covered = true;
  assert.equal(budget(), PACED_WORK.frameBudgetMs);
});

void test('a cover never fills a frame while the graphics card is still behind', async (): Promise<void> => {
  const { pacer, budget }: CoverPace = coverPace(clock(), { mark: (): number => 0, finished: (): boolean => false }, (): boolean => true);
  await pacer.next();
  assert.equal(budget(), 0);
});

void test('work that used up its waiting in view waits for the graphics card again once it is covered', async (): Promise<void> => {
  const timer: FramePacer = clock();
  let covered: boolean = false;
  const pace: CoverPace = coverPace(timer, { mark: (): number => 0, finished: (): boolean => false }, (): boolean => covered);
  await framesFor(pace, timer, 40);
  assert.equal(await framesFor(pace, timer, 5), 5);
  covered = true;
  assert.ok((await framesFor(pace, timer, 5)) > 5);
});
