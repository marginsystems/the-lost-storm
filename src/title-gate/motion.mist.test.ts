import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_AT_REST, GATE_MOTION, gatePose, passed, passing } from './motion.ts';
import type { GateTimes } from './motion.ts';

const FRAME: number = 1 / 60;
const MISTED: GateTimes = { ...GATE_AT_REST, pressed: 0, parted: 1.1, ending: 'mist' };

void test('play is asked for on the first frame the mist is full, not later', (): void => {
  const full: number = 1.1 + GATE_MOTION.cross.takes.mist;
  assert.ok(!passed(MISTED, full - FRAME) && passed(MISTED, full + FRAME));
  assert.ok(gatePose(MISTED, full - 3 * FRAME, 0).mist < 1);
  assert.equal(gatePose(MISTED, full + FRAME, 0).mist, 1);
  assert.ok(gatePose(MISTED, 1.1 + GATE_MOTION.cross.passes.mist, 0).mist > 0.6 && passing(MISTED, 1.1 + GATE_MOTION.cross.passes.mist + FRAME));
});
