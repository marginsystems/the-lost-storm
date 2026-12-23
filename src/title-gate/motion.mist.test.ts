import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_AT_REST, GATE_MOTION, gatePose, passed, passing, thinning } from './motion.ts';
import type { GateTimes } from './motion.ts';

const FRAME: number = 1 / 60;
const MISTED: GateTimes = { ...GATE_AT_REST, pressed: 0, parted: 1.1, ending: 'mist' };

function mistAt(parted: number): number {
  return gatePose(MISTED, 1.1 + parted, 0).mist;
}

void test('play is asked for on the first frame the mist is full, not later', (): void => {
  const full: number = 1.1 + GATE_MOTION.cross.takes.mist;
  assert.ok(!passed(MISTED, full - FRAME) && passed(MISTED, full + FRAME));
  assert.ok(gatePose(MISTED, full - 3 * FRAME, 0).mist < 1);
  assert.equal(gatePose(MISTED, full + FRAME, 0).mist, 1);
  assert.ok(gatePose(MISTED, 1.1 + GATE_MOTION.cross.passes.mist, 0).mist > 0.5 && passing(MISTED, 1.1 + GATE_MOTION.cross.passes.mist + FRAME));
});

void test('the mist starts to thin at once, never jumps and comes to rest softly', (): void => {
  const { takes } = GATE_MOTION.thin;
  const step = (at: number): number => thinning(at + FRAME) - thinning(at);
  assert.deepEqual([thinning(0), thinning(takes), thinning(takes + 1)], [0, 1, 1]);
  assert.ok(thinning(0.15) > 0.13);
  assert.ok(step(0) < 0.03);
  assert.ok(step(takes - FRAME) < step(0) * 0.5);
});

void test('the mist pours at one steady pace and is full in time for play', (): void => {
  const { mistFrom, mistTo, takes }: { readonly mistFrom: number; readonly mistTo: number; readonly takes: { readonly mist: number } } = GATE_MOTION.cross;
  const step = (parted: number): number => mistAt(parted + FRAME) - mistAt(parted);
  assert.equal(mistAt(mistFrom - FRAME), 0);
  assert.ok(Math.abs(step(mistFrom + 0.1) - step(mistTo - 0.1)) < 1e-9);
  assert.ok(mistTo - mistFrom > 0.7 && mistTo < takes.mist);
});
