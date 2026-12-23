import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FramePacer, GpuPacer } from './paced-work.ts';
import { warmupPacer } from './paced-work.ts';

void test('the unheld side of a warm-up pacer gives the next frame while the graphics card is still behind, but keeps a pause', async (): Promise<void> => {
  let frames: number = 0;
  let paused: boolean = true;
  const pacer: FramePacer = {
    now: (): number => frames,
    next: (): Promise<void> => {
      frames += 1;
      if (frames === 3) paused = false;
      return Promise.resolve();
    },
  };
  const warm: GpuPacer = warmupPacer(pacer, { mark: (): number => 1, finished: (): boolean => false }, (): boolean => paused);
  await warm.unheld?.next();
  assert.equal(frames, 3);
  await warm.unheld?.next();
  assert.equal(frames, 4);
});
