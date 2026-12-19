import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameSample, RenderScale } from './render-scale.ts';
import { createRenderScale, RENDER_SCALE } from './render-scale.ts';

const BACKED_UP: FrameSample = { intervalMs: 33.3, workMs: 18, gpuQueued: RENDER_SCALE.gpuBacklog + 2 };
const BUSY_HERE: FrameSample = { intervalMs: 33.3, workMs: 18, gpuQueued: 1 };

function framesToDrop(scale: RenderScale, sample: FrameSample, most: number): number | null {
  for (let index: number = 1; index <= most; index += 1) if (scale.observe(sample)) return index;
  return null;
}

void test('slow frames with frames queued behind the GPU lower the scale, even when blocked GL calls make the frame look busy', (): void => {
  const scale: RenderScale = createRenderScale(2);
  assert.notEqual(framesToDrop(scale, BACKED_UP, 200), null);
  assert.ok(scale.scale < 1);
});

void test('slow frames that are busy on the main thread with an idle GPU leave the scale alone', (): void => {
  const scale: RenderScale = createRenderScale(2);
  assert.equal(framesToDrop(scale, BUSY_HERE, 400), null);
  assert.equal(scale.scale, 1);
});

const DEEP: FrameSample = { intervalMs: 20, workMs: 6, gpuQueued: RENDER_SCALE.deepQueue };
const CLEAR: FrameSample = { ...DEEP, intervalMs: 12, gpuQueued: 1 };

void test('a deep pipeline that keeps pace leaves resolution alone', (): void => {
  assert.equal(framesToDrop(createRenderScale(2), { ...DEEP, intervalMs: 16.7 }, RENDER_SCALE.raiseAfter), null);
  assert.equal(framesToDrop(createRenderScale(2, 30), { ...DEEP, intervalMs: 33.3 }, RENDER_SCALE.raiseAfter), null);
});

void test('a sustained deep queue lowers resolution when frames regularly take 20 ms', (): void => {
  const scale: RenderScale = createRenderScale(2);
  assert.equal(framesToDrop(scale, DEEP, RENDER_SCALE.window), RENDER_SCALE.window);
  assert.ok(scale.scale < 1);
});

void test('brief queues do not accumulate across windows and a normal pipeline stays sharp', (): void => {
  const scale: RenderScale = createRenderScale(2);
  for (let index: number = 0; index < RENDER_SCALE.raiseAfter; index += 1) {
    assert.equal(scale.observe(index % RENDER_SCALE.window === 0 ? DEEP : { ...CLEAR, gpuQueued: RENDER_SCALE.deepQueue - 1 }), false);
  }
});

void test('recurring pressure delays recovery until there is room for more pixels', (): void => {
  const scale: RenderScale = createRenderScale(2);
  framesToDrop(scale, BACKED_UP, RENDER_SCALE.window);
  const reduced: number = scale.scale;
  for (let index: number = 0; index < RENDER_SCALE.raiseAfter + RENDER_SCALE.settle; index += 1) {
    assert.equal(scale.observe(index % 10 === 0 ? DEEP : CLEAR), false);
  }
  assert.equal(scale.scale, reduced);
  assert.equal(framesToDrop(scale, CLEAR, RENDER_SCALE.raiseAfter), RENDER_SCALE.raiseAfter);
  assert.equal(scale.scale, 1);
});

void test('the earlier drop needs a deep queue for at least forty percent of the window', (): void => {
  const threshold: number = Math.ceil(RENDER_SCALE.window * RENDER_SCALE.deepShare);
  for (const count of [threshold - 1, threshold]) {
    const scale: RenderScale = createRenderScale(2);
    for (let index: number = 0; index < RENDER_SCALE.window; index += 1) {
      scale.observe(index < count ? DEEP : CLEAR);
    }
    assert.equal(scale.scale < 1, count === threshold);
  }
});
