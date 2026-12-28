import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameSample, RenderScale } from './render-scale.ts';
import { createRenderScale, frameBudgetMs, RENDER_SCALE } from './render-scale.ts';

const PACED: FrameSample = { intervalMs: 33.3, workMs: 5, gpuQueued: 1 };
const PACED_MISSED: FrameSample = { intervalMs: 66.7, workMs: 5, gpuQueued: 1 };

function feed(scale: RenderScale, sample: FrameSample, count: number): number {
  let changes: number = 0;
  for (let index: number = 0; index < count; index += 1) if (scale.observe(sample)) changes += 1;
  return changes;
}

void test('the frame budget follows a capped rate and never drops below a 60 Hz frame', (): void => {
  assert.equal(frameBudgetMs(null), RENDER_SCALE.budgetMs);
  assert.equal(frameBudgetMs(30), 1000 / 30);
  assert.equal(frameBudgetMs(120), RENDER_SCALE.budgetMs);
});

void test('a game paced to 30 frames a second keeps full resolution while it holds that pace', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(feed(scale, PACED, 2000), 0);
  assert.equal(scale.scale, 1);
});

void test('a paced game that misses its own pace on the GPU still lowers the scale', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(feed(scale, PACED_MISSED, RENDER_SCALE.window), 1);
  assert.equal(scale.scale, 0.6875);
});

void test('pacing an unpaced scale moves its budget', (): void => {
  const scale: RenderScale = createRenderScale(1.25);
  scale.pace(30);
  assert.equal(feed(scale, PACED, 2000), 0);
  scale.pace(null);
  assert.equal(feed(scale, PACED, RENDER_SCALE.settle + RENDER_SCALE.window), 1);
});

void test('a phone that repeatedly misses presentation with completed fences keeps the sharp floor and can recover', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  const delayed: FrameSample = { intervalMs: 80, workMs: 27, gpuQueued: 0 };
  assert.equal(feed(scale, delayed, RENDER_SCALE.window * (RENDER_SCALE.presentationWindows - 1)), 0);
  assert.equal(feed(scale, delayed, RENDER_SCALE.window), 1);
  assert.equal(feed(scale, delayed, 600), 0);
  assert.equal(scale.scale, 0.875);
  feed(scale, PACED, RENDER_SCALE.raiseAfter * 8);
  assert.equal(scale.scale, 1);
});

void test('a few missed callbacks or a busy game thread leave phone resolution alone', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  for (let index: number = 0; index < 600; index += 1) {
    scale.observe(index % 5 === 0 ? { intervalMs: 125, workMs: 18, gpuQueued: 0 } : PACED);
  }
  assert.equal(feed(scale, { intervalMs: 80, workMs: 65, gpuQueued: 0 }, 600), 0);
  assert.equal(scale.scale, 1);
});

void test('late callbacks alone never trigger subpixel rescue, but a subsequent GPU backlog still can', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(feed(scale, { intervalMs: 50, workMs: 9, gpuQueued: 0 }, RENDER_SCALE.window * RENDER_SCALE.presentationWindows), 1);
  assert.equal(scale.scale, 0.875);
  assert.equal(feed(scale, PACED_MISSED, RENDER_SCALE.settle + RENDER_SCALE.window), 1);
  assert.equal(scale.scale, 0.6);
});

void test('a long Hall fight with empty fences does not repeatedly shrink the portrait canvas', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  const slow: FrameSample = { intervalMs: 64, workMs: 30, gpuQueued: 0 };
  for (let index: number = 0; index < 900; index += 1) {
    scale.observe(index % 15 === 0 ? PACED_MISSED : slow);
    assert.ok(Math.floor(430 * 1.25 * scale.scale) >= 430);
  }
  assert.equal(scale.scale, 0.875);
});

void test('after an overload, late callbacks with no remaining GPU queue let the Hall return to its sharp floor', (): void => {
  for (const [ratio, fps, sharp] of [[1.25, 30, 0.875], [1.5, null, 0.6875]] as const) {
    const scale: RenderScale = createRenderScale(ratio, fps);
    feed(scale, PACED_MISSED, 240);
    assert.ok(scale.scale < sharp);
    const late: FrameSample = { intervalMs: 52, workMs: 24, gpuQueued: 0 };
    feed(scale, late, RENDER_SCALE.raiseAfter * 8);
    assert.equal(scale.scale, sharp);
    assert.equal(feed(scale, late, RENDER_SCALE.raiseAfter * 4), 0);
    assert.ok(feed(scale, PACED_MISSED, RENDER_SCALE.window * 2) > 0);
    assert.ok(scale.scale < sharp);
  }
});

void test('frequent smaller delays try one sharp step without dropping below a pixel per CSS pixel', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(feed(scale, { intervalMs: 45, workMs: 15, gpuQueued: 0 }, 600), 1);
  assert.equal(scale.scale, 0.875);
  assert.equal(feed(scale, PACED, RENDER_SCALE.raiseAfter * 2), 1);
  assert.equal(scale.scale, 1);
});
