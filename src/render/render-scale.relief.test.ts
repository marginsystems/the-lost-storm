import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FrameSample, RenderScale, SceneRelief } from './render-scale.ts';
import { createRenderScale, RENDER_SCALE } from './render-scale.ts';

const SMOOTH: FrameSample = { intervalMs: 16.7, workMs: 5, gpuQueued: 1 };
const STUCK: FrameSample = { intervalMs: 50, workMs: 5, gpuQueued: 1 };
const BUSY_PAGE: FrameSample = { intervalMs: 22, workMs: 21, gpuQueued: 0 };
const HELD_BACK: FrameSample = { intervalMs: 33.3, workMs: 3, gpuQueued: 0 };

interface Extra extends SceneRelief {
  readonly log: string[];
  readonly steps: number;
  given: number;
}

function extra(steps: number = 1): Extra {
  const made: Extra = {
    log: [],
    steps,
    given: 0,
    give(): boolean {
      if (made.given >= made.steps) return false;
      made.given += 1;
      made.log.push('given');
      return true;
    },
    takeBack(): boolean {
      if (made.given === 0) return false;
      made.given -= 1;
      made.log.push('back');
      return true;
    },
    restore(): void {
      made.given = 0;
      made.log.push('restored');
    },
  };
  return made;
}

function feed(scale: RenderScale, sample: FrameSample, count: number): number {
  let changes: number = 0;
  for (let index: number = 0; index < count; index += 1) if (scale.observe(sample)) changes += 1;
  return changes;
}

void test('a slow GPU loses the extra first and pixels only when that was not enough', (): void => {
  const given: Extra = extra();
  const scale: RenderScale = createRenderScale(1, null, given);
  assert.equal(feed(scale, STUCK, RENDER_SCALE.window), 0);
  assert.deepEqual(given.log, ['given']);
  assert.equal(scale.scale, 1);
  assert.equal(feed(scale, STUCK, RENDER_SCALE.settle + RENDER_SCALE.window), 1);
  assert.equal(scale.scale, 0.6);
});

void test('a page that cannot keep up loses the extra although fewer pixels would not help it', (): void => {
  const given: Extra = extra();
  const scale: RenderScale = createRenderScale(1.5, null, given);
  assert.equal(feed(scale, BUSY_PAGE, 600), 0);
  assert.deepEqual(given.log, ['given']);
  assert.equal(scale.scale, 1);
});

void test('a browser that holds an idle game at 30 frames a second takes nothing away', (): void => {
  const given: Extra = extra();
  const scale: RenderScale = createRenderScale(1.5, null, given);
  feed(scale, HELD_BACK, 600);
  assert.deepEqual(given.log, []);
  assert.equal(scale.scale, 1);
});

void test('the extra comes back only after half a minute of smooth frames', (): void => {
  const given: Extra = extra();
  const scale: RenderScale = createRenderScale(1, null, given);
  feed(scale, BUSY_PAGE, RENDER_SCALE.window);
  feed(scale, SMOOTH, RENDER_SCALE.takeBackAfter - RENDER_SCALE.raiseAfter);
  assert.deepEqual(given.log, ['given']);
  feed(scale, SMOOTH, RENDER_SCALE.raiseAfter * 2);
  assert.deepEqual(given.log, ['given', 'back']);
});

void test('an extra with two steps loses both before a pixel', (): void => {
  const given: Extra = extra(2);
  const scale: RenderScale = createRenderScale(1, null, given);
  assert.equal(feed(scale, STUCK, RENDER_SCALE.window * 2 + RENDER_SCALE.settle), 0);
  assert.deepEqual(given.log, ['given', 'given']);
  assert.equal(scale.scale, 1);
  assert.equal(feed(scale, STUCK, RENDER_SCALE.settle + RENDER_SCALE.window), 1);
});

void test('a picture size the player fixed brings the extra back', (): void => {
  const given: Extra = extra();
  const scale: RenderScale = createRenderScale(1, null, given);
  feed(scale, STUCK, RENDER_SCALE.window);
  scale.hold();
  assert.deepEqual(given.log, ['given', 'restored']);
  assert.equal(given.given, 0);
});
