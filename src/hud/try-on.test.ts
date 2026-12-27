import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RESTING_TURN, settleTurn, turnAngle } from '../profile/figure-turn.ts';
import { turnGear } from './try-on.ts';

void test('keyboard rotation eases to the requested angle and accepts a reversal mid-turn', (): void => {
  const step = Math.PI / 3;
  const turn = turnGear(RESTING_TURN, 100, step, false);
  const midway = turnAngle(turn, 160);
  assert.ok(midway > 0 && midway < step);
  assert.equal(turnAngle(settleTurn(turn, 1600), 1600), step);
  const reverse = turnGear(turn, 160, -step, false);
  assert.equal(turnAngle(reverse, 160), midway);
  assert.ok(turnAngle(reverse, 280) < midway);
});

void test('reduced motion turns immediately and never starts a coast', (): void => {
  assert.deepEqual(turnGear(RESTING_TURN, 10, Math.PI, true), { kind: 'rest', angle: Math.PI });
});
