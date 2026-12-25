import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdownSeconds, SKILL_COUNTDOWN } from './skill-countdown.ts';

void test('a long skill counts down the actual time left, rounding a partial second up', (): void => {
  assert.equal(countdownSeconds(28, 28), 28);
  assert.equal(countdownSeconds(3.2, 3.2), 4);
  assert.equal(countdownSeconds(3, 3.2), 3);
  assert.equal(countdownSeconds(1.01, 3.2), 2);
  assert.equal(countdownSeconds(0.01, 3.2), 1);
});

void test('the countdown disappears at the ready threshold and never labels a short or cleared slot', (): void => {
  assert.equal(countdownSeconds(1, SKILL_COUNTDOWN.readyMinCooldown), 1);
  assert.equal(countdownSeconds(1, SKILL_COUNTDOWN.readyMinCooldown - 0.1), 0);
  assert.equal(countdownSeconds(2, 0), 0);
  assert.equal(countdownSeconds(SKILL_COUNTDOWN.coolingEpsilon, 4), 0);
  assert.equal(countdownSeconds(0, 4), 0);
  assert.equal(countdownSeconds(-1, 4), 0);
});
