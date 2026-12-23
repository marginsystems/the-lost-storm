import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FreshPace } from './fresh-pace.ts';
import { createFreshPace, FRESH_PACE } from './fresh-pace.ts';

void test('a graphics card that already knows the shaders is given twice as many each frame, up to a limit', (): void => {
  const pace: FreshPace = createFreshPace();
  const allowed: number[] = Array.from({ length: 6 }, (): number => {
    pace.learn(pace.allowed, FRESH_PACE.easyMs / 2);
    return pace.allowed;
  });
  assert.deepEqual(allowed, [8, 16, 32, 64, 64, 64]);
});

void test('a graphics card that stalls on new shaders is given fewer, down to one a frame', (): void => {
  const pace: FreshPace = createFreshPace();
  const allowed: number[] = Array.from({ length: 4 }, (): number => {
    pace.learn(pace.allowed, FRESH_PACE.heavyMs * 3);
    return pace.allowed;
  });
  assert.deepEqual(allowed, [2, 1, 1, 1]);
});

void test('frames that brought nothing new, or only a little of what they could, teach nothing about more', (): void => {
  const pace: FreshPace = createFreshPace();
  pace.learn(0, FRESH_PACE.heavyMs * 3);
  pace.learn(1, 0);
  pace.learn(FRESH_PACE.first, (FRESH_PACE.easyMs + FRESH_PACE.heavyMs) / 2);
  assert.equal(pace.allowed, FRESH_PACE.first);
});
