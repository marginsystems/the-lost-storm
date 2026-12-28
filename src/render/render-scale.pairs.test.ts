import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFramePace, type FramePace } from '../frame-pace.ts';
import { createRenderScale, RENDER_SCALE, type RenderScale } from './render-scale.ts';

function alternate(scale: RenderScale, queued: number): number {
  const pace: FramePace = createFramePace(30);
  let last: number = 0;
  let changes: number = 0;
  assert.ok(pace.due(last));
  for (let frame: number = 1; frame <= 600; frame += 1) {
    const now: number = (frame * 1000) / 30 + (frame % 2 === 0 ? 0 : 44 - 1000 / 30);
    assert.ok(pace.due(now));
    if (scale.observe({ intervalMs: now - last, workMs: 9, gpuQueued: queued })) changes += 1;
    last = now;
  }
  return changes;
}

void test('uneven presentation at 30 FPS keeps full phone resolution and can restore it', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(alternate(scale, 0), 0);
  for (let frame: number = 0; frame < RENDER_SCALE.window * RENDER_SCALE.presentationWindows; frame += 1) {
    scale.observe({ intervalMs: 50, workMs: 9, gpuQueued: 0 });
  }
  assert.equal(scale.scale, 0.875);
  assert.equal(alternate(scale, 0), 1);
  assert.equal(scale.scale, 1);
});

void test('a matching average does not hide GPU pressure on late frames', (): void => {
  const scale: RenderScale = createRenderScale(1.25, 30);
  assert.equal(alternate(scale, 2), 1);
  assert.equal(scale.scale, 0.875);
});
