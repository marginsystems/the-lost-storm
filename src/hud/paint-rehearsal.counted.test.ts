import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameTicks, PaintRehearsal } from './paint-rehearsal.ts';
import { createPaintRehearsal, PAINT_REHEARSAL, REHEARSAL_FRAMES } from './paint-rehearsal.ts';

const SLOW_EVERY: number = 3;

function quiet(): void {
  return undefined;
}

void test('each step of the rehearsal is counted once, however many slow frames it takes', async (): Promise<void> => {
  const counted: number[] = [];
  let frames: number = 0;
  let at: number = 0;
  const ticks: FrameTicks = {
    next(): Promise<void> {
      frames += 1;
      at += frames % SLOW_EVERY === 0 ? PAINT_REHEARSAL.calm.frameMs * 2 : 1;
      return Promise.resolve();
    },
    now: (): number => at,
  };
  const rehearsal: PaintRehearsal = createPaintRehearsal({ raise: quiet, spread: quiet, stir: quiet, strike: quiet });
  await rehearsal.run(ticks, (done: number, total: number): void => {
    assert.equal(total, REHEARSAL_FRAMES);
    counted.push(done);
  });
  assert.ok(frames > REHEARSAL_FRAMES);
  assert.deepEqual(counted, Array.from({ length: REHEARSAL_FRAMES }, (_: unknown, index: number): number => index + 1));
});
