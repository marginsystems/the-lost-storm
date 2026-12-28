import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FramePacer, GpuWork } from './paced-work.ts';
import { idleGpuPacer } from './paced-work.ts';

void test('a suspended preload waits for both the player and GPU without filling the scene queue with new fences', async (): Promise<void> => {
  let frame: number = 0;
  let fences: number = 0;
  const timer: FramePacer = {
    now: (): number => frame * 16,
    next(): Promise<void> {
      frame += 1;
      assert.ok(frame < 100);
      return Promise.resolve();
    },
  };
  const marked: number[] = [];
  const gpu: GpuWork = {
    mark(): number {
      marked.push(frame);
      return ++fences;
    },
    finished: (ticket: number): boolean => frame >= ticket * 10,
  };
  let resume: number = 7;
  const pace: FramePacer = idleGpuPacer(timer, gpu, (): boolean => {
    if (frame === 7 && resume === 7) {
      queueMicrotask((): void => {
        resume = 9;
      });
    }
    return frame < resume || (frame >= 12 && frame < 34);
  });
  await pace.next();
  assert.equal(frame, 10);
  assert.equal(fences, 1);
  await pace.next();
  assert.equal(frame, 34);
  assert.equal(fences, 2);
  const compile: FramePacer = idleGpuPacer(timer, gpu, (): boolean => frame < 39);
  await (compile.unheld ?? compile).next();
  assert.equal(frame, 39);
  assert.equal(fences, 2);
  assert.deepEqual(marked, [9, 10]);
});
