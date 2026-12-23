import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VfxImpact } from '../../sim/content/vfx-types.ts';
import { impactOfEnd } from './projectile-views.ts';

const IMPACT: VfxImpact = { sparks: 10, flash: 1 };

void test('a solid shot that hits a body leaves the pieces to the body, and keeps its light', (): void => {
  assert.deepEqual(impactOfEnd(IMPACT, true, 'quarrel'), { sparks: 0, flash: 1 });
});

void test('a spell still bursts on what it hits', (): void => {
  assert.deepEqual(impactOfEnd(IMPACT, true, 'comet'), IMPACT);
});

void test('a shot that hits nothing ends with a small burst of its own, solid or not', (): void => {
  const missed: VfxImpact = impactOfEnd(IMPACT, false, 'quarrel');
  assert.ok(missed.sparks > 0 && missed.sparks < IMPACT.sparks);
  assert.deepEqual(impactOfEnd(IMPACT, false, 'ember'), missed);
});
