import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSceneDraw } from './frame-gate.ts';
import { framePressure, type FramePressure } from './frame-pressure.ts';
import type { GpuBacklog } from './render/gpu-fence.ts';

void test('a Hideout fence that finishes during the update frees a draw without a second poll', (): void => {
  let polls: number = 0;
  let batches: number = 3;
  const pressure: FramePressure = framePressure({
    gpuQueued(backlog: GpuBacklog): number {
      polls += 1;
      backlog.batches = batches;
      return batches + 2;
    },
  });
  const draw = createSceneDraw();
  pressure.begin(true);
  assert.equal(polls, 0);
  batches -= 1;
  assert.equal(pressure.read(), 4);
  assert.equal(draw(10, pressure.drawDepth(true), false), true);
  assert.equal(polls, 1);
  pressure.begin(true);
  batches += 1;
  assert.equal(draw(30, pressure.drawDepth(true), false), false);
  assert.equal(pressure.read(), 5);
  assert.equal(polls, 2);
});

void test('blocking transitions poll early, and leaving the square restores raw fence limits', (): void => {
  let queued: number = 3;
  const pressure: FramePressure = framePressure({
    gpuQueued(backlog: GpuBacklog): number {
      backlog.batches = 1;
      return queued;
    },
  });
  assert.equal(pressure.begin(false), 3);
  queued = 0;
  assert.equal(pressure.drawDepth(false), 3);
  pressure.begin(true);
  assert.equal(pressure.read(), 0);
  queued = 3;
  assert.equal(pressure.read(), 0);
  pressure.begin(true);
  assert.equal(pressure.drawDepth(false), 3);
});
