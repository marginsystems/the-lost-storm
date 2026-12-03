import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldPulseReady, SKILL_BAR } from './skill-bar.ts';

void test('a slot flashes ready only when a real cooldown finishes on the same skill', (): void => {
  assert.equal(shouldPulseReady(true, false, SKILL_BAR.readyMinCooldown, false), true);
  assert.equal(shouldPulseReady(true, false, 4.5, false), true);
  assert.equal(shouldPulseReady(true, false, SKILL_BAR.readyMinCooldown - 0.1, false), false);
  assert.equal(shouldPulseReady(null, false, 4.5, false), false);
  assert.equal(shouldPulseReady(false, false, 4.5, false), false);
  assert.equal(shouldPulseReady(true, true, 4.5, false), false);
  assert.equal(shouldPulseReady(true, false, 4.5, true), false);
});
