import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEAR_OUT, clearOut } from './clear-out.ts';
import type { FramePacer } from './render/paced-work.ts';

interface Frames extends FramePacer {
  count: number;
}

function frames(): Frames {
  const pacer: Frames = {
    count: 0,
    now: (): number => 0,
    next: (): Promise<void> => {
      pacer.count += 1;
      return Promise.resolve();
    },
  };
  return pacer;
}

void test('it reserves one block a frame and is done after a fixed number of frames', async (): Promise<void> => {
  const pacer: Frames = frames();
  const reservedAt: number[] = [];
  await clearOut(pacer, (bytes: number): ArrayBuffer => {
    assert.equal(bytes, CLEAR_OUT.frameBytes);
    reservedAt.push(pacer.count);
    return new ArrayBuffer(0);
  });
  assert.deepEqual(reservedAt, Array.from({ length: CLEAR_OUT.frames }, (_: unknown, at: number): number => at));
  assert.equal(pacer.count, CLEAR_OUT.frames);
});

void test('a browser that has no room to reserve just carries on', async (): Promise<void> => {
  const pacer: Frames = frames();
  let asked: number = 0;
  await clearOut(pacer, (): ArrayBuffer => {
    asked += 1;
    if (asked === 3) throw new RangeError('Array buffer allocation failed');
    return new ArrayBuffer(0);
  });
  assert.equal(asked, 3);
  assert.equal(pacer.count, 2);
});
