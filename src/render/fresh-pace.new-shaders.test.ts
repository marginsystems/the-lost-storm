import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FreshPace } from './fresh-pace.ts';
import { createFreshPace, FRESH_PACE } from './fresh-pace.ts';

void test('a card that answers fast is still never handed more new shaders at once than it can finish in under a second', (): void => {
  const pace: FreshPace = createFreshPace(FRESH_PACE.mostNew);
  for (let step: number = 0; step < 6; step += 1) pace.learn(pace.allowed, FRESH_PACE.easyMs / 2);
  assert.equal(pace.allowed, FRESH_PACE.mostNew);
});
