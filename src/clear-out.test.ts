import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLEAR_OUT, clearOut, clearOutOn } from './clear-out.ts';
import type { FramePacer } from './render/paced-work.ts';

const LARGEST_BUFFER_GIVEN_GB: number = 8;
const LARGEST_BUFFER_ASKED_GB: number = 32;
const GB: number = 1024 ** 3;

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

void test('it asks once for a buffer no browser can give, in a frame of its own', async (): Promise<void> => {
  const pacer: Frames = frames();
  const asked: { readonly bytes: number; readonly frame: number }[] = [];
  const cleaned: boolean = await clearOut(pacer, (bytes: number): ArrayBuffer => {
    asked.push({ bytes, frame: pacer.count });
    throw new RangeError('Array buffer allocation failed');
  });
  assert.equal(cleaned, true);
  assert.deepEqual(asked, [{ bytes: CLEAR_OUT.impossibleBytes, frame: 1 }]);
  assert.equal(pacer.count, 2);
});

void test('the size asked for is over what a browser gives and under what an engine turns away unread', (): void => {
  assert.ok(CLEAR_OUT.impossibleBytes > LARGEST_BUFFER_GIVEN_GB * GB);
  assert.ok(CLEAR_OUT.impossibleBytes < LARGEST_BUFFER_ASKED_GB * GB);
});

void test('a browser that does give the buffer just carries on', async (): Promise<void> => {
  const pacer: Frames = frames();
  assert.equal(await clearOut(pacer, (): ArrayBuffer => new ArrayBuffer(1)), false);
  assert.equal(pacer.count, 2);
});

void test('a phone, which lets go of other zones as it goes, is never asked', async (): Promise<void> => {
  const asked: boolean[] = [];
  const clearOn = (releaseOtherZones: boolean): Promise<void> => clearOutOn({ releaseOtherZones }, frames(), (): ArrayBuffer => {
    asked.push(releaseOtherZones);
    return new ArrayBuffer(1);
  });
  await clearOn(true);
  await clearOn(false);
  assert.deepEqual(asked, [false]);
});
