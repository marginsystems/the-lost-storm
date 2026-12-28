import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRenderScale, RENDER_SCALE } from './render-scale.ts';

void test('short bursts on a stationary shore with completed fences leave the backing canvas alone', (): void => {
  const scale = createRenderScale(1.25, 30);
  let changes: number = 0;
  for (let minute: number = 0; minute < 4; minute += 1) {
    for (let frame: number = 0; frame < 1770; frame += 1) {
      if (scale.observe({ intervalMs: frame < 36 ? 60 : 33.33, workMs: 5.3, gpuQueued: 0 })) changes += 1;
    }
  }
  assert.equal(changes, 0);
  for (let frame: number = 0; frame < RENDER_SCALE.window; frame += 1) {
    if (scale.observe({ intervalMs: 80, workMs: 9, gpuQueued: 2 })) changes += 1;
  }
  assert.equal(changes, 1);
  assert.ok(scale.scale < 1);
});
