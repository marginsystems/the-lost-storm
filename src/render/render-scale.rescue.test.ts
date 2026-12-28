import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameSample, RenderScale } from './render-scale.ts';
import { createRenderScale, RENDER_SCALE, rescueLevel, scaleSteps, sharpLevel } from './render-scale.ts';

const SMOOTH: FrameSample = { intervalMs: 16.7, workMs: 5, gpuQueued: 1 };
const LATE: FrameSample = { intervalMs: 33.3, workMs: 5, gpuQueued: 1 };
const STUCK: FrameSample = { intervalMs: 50, workMs: 5, gpuQueued: 1 };

function feed(scale: RenderScale, sample: FrameSample, count: number): number {
  let changes: number = 0;
  for (let index: number = 0; index < count; index += 1) if (scale.observe(sample)) changes += 1;
  return changes;
}

function untilChange(scale: RenderScale, sample: FrameSample, most: number): number {
  for (let index: number = 1; index <= most; index += 1) if (scale.observe(sample)) return index;
  return -1;
}

function feedMissing(scale: RenderScale, count: number): number {
  let changes: number = 0;
  for (let index: number = 0; index < count; index += 1) if (scale.observe(index % 5 === 0 ? LATE : SMOOTH)) changes += 1;
  return changes;
}

void test('the sharp floor stays at one pixel per CSS pixel', (): void => {
  assert.deepEqual([2, 1.5, 1.25, 1, 0.75].map((ratio: number): number | undefined => scaleSteps(ratio)[sharpLevel(ratio)]), [0.5, 0.6875, 0.875, 1, 1]);
});

void test('a rescue goes straight to the step whose pixels fit the budget, and always moves', (): void => {
  const steps: readonly number[] = scaleSteps(1);
  assert.equal(steps[rescueLevel(steps, 0, 33.3, RENDER_SCALE.budgetMs)], 0.6875);
  assert.equal(steps[rescueLevel(steps, 0, 25, RENDER_SCALE.budgetMs)], 0.75);
  assert.equal(steps[rescueLevel(steps, 0, 200, RENDER_SCALE.budgetMs)], 0.6);
  assert.equal(steps[rescueLevel(steps, 3, 17, RENDER_SCALE.budgetMs)], 0.6);
});

void test('a laptop at ratio 1 stuck at 20 frames a second reaches the lowest scale within one window', (): void => {
  const scale: RenderScale = createRenderScale(1);
  assert.equal(untilChange(scale, STUCK, RENDER_SCALE.window * 2), RENDER_SCALE.window);
  assert.equal(scale.scale, 0.6);
  assert.equal(feed(scale, STUCK, 2000), 0);
});

void test('a GPU that only just misses keeps one pixel per CSS pixel', (): void => {
  const plain: RenderScale = createRenderScale(1);
  assert.equal(feedMissing(plain, 2000), 0);
  assert.equal(plain.scale, 1);
  const dense: RenderScale = createRenderScale(1.5);
  feedMissing(dense, 4000);
  assert.equal(dense.scale, 0.6875);
});

void test('a burst of hitches on a fast GPU is not a rescue, however long the hitches are', (): void => {
  const scale: RenderScale = createRenderScale(1);
  for (let index: number = 0; index < 600; index += 1) scale.observe(index % 5 === 0 ? { ...STUCK, intervalMs: 150 } : SMOOTH);
  assert.equal(scale.scale, 1);
});

void test('a phone paced at 30 frames a second is rescued only when it falls far below that pace', (): void => {
  const phone: RenderScale = createRenderScale(1, 30);
  assert.equal(feed(phone, LATE, 2000), 0);
  assert.equal(phone.scale, 1);
  feed(phone, { ...STUCK, intervalMs: 80 }, 200);
  assert.equal(phone.scale, 0.6);
});

void test('a raise that brings a stall back steps down once instead of starting a new rescue', (): void => {
  const scale: RenderScale = createRenderScale(1);
  feed(scale, STUCK, RENDER_SCALE.window);
  assert.equal(scale.scale, 0.6);
  assert.ok(untilChange(scale, SMOOTH, RENDER_SCALE.raiseAfter * 2) > 0);
  assert.ok(untilChange(scale, SMOOTH, RENDER_SCALE.raiseAfter * 2) > 0);
  assert.equal(scale.scale, 0.75);
  assert.ok(untilChange(scale, LATE, RENDER_SCALE.window * 2) > 0);
  assert.equal(scale.scale, 0.6875);
});

void test('after the shore backlog clears the Hall recovers native detail before the ordinary supersampling delay', (): void => {
  const scale: RenderScale = createRenderScale(1);
  feed(scale, STUCK, RENDER_SCALE.window);
  const wait: number = RENDER_SCALE.settle + RENDER_SCALE.window * RENDER_SCALE.sharpRecoveryWindows;
  assert.equal(untilChange(scale, SMOOTH, wait), wait);
  assert.equal(scale.scale, 0.6875);
  assert.equal(feed(scale, SMOOTH, wait * 3), 3);
  assert.equal(scale.scale, 1);
  assert.equal(feed(scale, SMOOTH, wait), 0);
});

void test('a phone rebuilds only to the sharp floor after clean windows and retains the supersampling delay', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  const held: FrameSample = { intervalMs: 80, workMs: 9, gpuQueued: 2 };
  const clear: FrameSample = { intervalMs: 33.3, workMs: 9, gpuQueued: 0 };
  feed(scale, held, RENDER_SCALE.window);
  assert.ok(scale.scale < 0.875);
  const wait: number = RENDER_SCALE.settle + RENDER_SCALE.window * RENDER_SCALE.sharpRecoveryWindows;
  while (scale.scale < 0.875) assert.equal(untilChange(scale, clear, wait), wait);
  assert.equal(scale.scale, 0.875);
  assert.equal(untilChange(scale, clear, RENDER_SCALE.settle + RENDER_SCALE.raiseAfter), RENDER_SCALE.settle + RENDER_SCALE.raiseAfter);
});

void test('queue pressure and slow presentation interrupt early recovery, and a failed raise restores backoff', (): void => {
  const scale: RenderScale = createRenderScale(1);
  const window: number = RENDER_SCALE.window;
  feed(scale, STUCK, window);
  const reduced: number = scale.scale;
  feed(scale, SMOOTH, RENDER_SCALE.settle + window);
  feed(scale, { ...SMOOTH, gpuQueued: RENDER_SCALE.deepQueue }, window);
  feed(scale, SMOOTH, window);
  feed(scale, { ...STUCK, gpuQueued: 0 }, window);
  assert.equal(scale.scale, reduced);
  assert.equal(untilChange(scale, SMOOTH, window * 2), window * 2);
  assert.equal(untilChange(scale, STUCK, RENDER_SCALE.settle + window), RENDER_SCALE.settle + window);
  assert.equal(scale.scale, reduced);
  assert.equal(feed(scale, SMOOTH, RENDER_SCALE.settle + RENDER_SCALE.raiseAfter), 0);
  assert.equal(feed(scale, SMOOTH, RENDER_SCALE.raiseAfter), 1);
});

void test('a held retry resumes sharpness recovery without erasing backoff for the next failed raise', (): void => {
  const scale: RenderScale = createRenderScale(1);
  const wait: number = RENDER_SCALE.settle + RENDER_SCALE.window * RENDER_SCALE.sharpRecoveryWindows;
  const drop: number = RENDER_SCALE.settle + RENDER_SCALE.window;
  const retry: number = RENDER_SCALE.raiseAfter * RENDER_SCALE.backoff;
  const held: number = RENDER_SCALE.settle + RENDER_SCALE.undoneWithin;
  feed(scale, STUCK, RENDER_SCALE.window);
  assert.equal(untilChange(scale, SMOOTH, wait), wait);
  assert.equal(untilChange(scale, STUCK, drop), drop);
  assert.equal(untilChange(scale, SMOOTH, RENDER_SCALE.settle + retry), RENDER_SCALE.settle + retry);
  assert.equal(untilChange(scale, SMOOTH, held), held);
  assert.equal(scale.scale, 0.75);
  assert.equal(untilChange(scale, STUCK, drop), drop);
  const longer: number = RENDER_SCALE.settle + retry * RENDER_SCALE.backoff;
  assert.equal(untilChange(scale, SMOOTH, longer), longer);
  assert.equal(scale.scale, 0.75);
});

void test('a successful retry restores early recovery only after the higher resolution holds', (): void => {
  const scale: RenderScale = createRenderScale(1);
  const wait: number = RENDER_SCALE.settle + RENDER_SCALE.window * RENDER_SCALE.sharpRecoveryWindows;
  feed(scale, STUCK, RENDER_SCALE.window);
  assert.equal(untilChange(scale, SMOOTH, wait), wait);
  feed(scale, STUCK, RENDER_SCALE.settle + RENDER_SCALE.window);
  assert.equal(scale.scale, 0.6);
  const retry: number = RENDER_SCALE.settle + RENDER_SCALE.raiseAfter * RENDER_SCALE.backoff;
  assert.equal(untilChange(scale, SMOOTH, retry), retry);
  assert.equal(scale.scale, 0.6875);
  assert.equal(feed(scale, SMOOTH, RENDER_SCALE.undoneWithin), 0);
  assert.ok(untilChange(scale, SMOOTH, RENDER_SCALE.window) > 0);
  assert.equal(scale.scale, 0.75);
  assert.equal(feed(scale, SMOOTH, wait * 2), 2);
  assert.equal(scale.scale, 1);
});
