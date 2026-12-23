import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GATE_AT_REST, GATE_MOTION, barSlide, gateImpacts, gatePose, passed, passing, settled, springTo, strainReached } from './motion.ts';
import type { GatePose, GateTimes } from './motion.ts';

const FRAME: number = 1 / 60;
const PRESSED: GateTimes = { ...GATE_AT_REST, pressed: 0 };
const PARTED: GateTimes = { ...PRESSED, parted: 1.1 };
const MISTED: GateTimes = { ...PARTED, ending: 'mist' };

function frames(times: GateTimes, from: number, to: number): readonly GatePose[] {
  return Array.from({ length: Math.round((to - from) / FRAME) + 1 }, (_: unknown, index: number): GatePose => gatePose(times, from + index * FRAME, 0));
}

function largestStep(poses: readonly GatePose[], read: (pose: GatePose) => number): number {
  return poses.slice(1).reduce((most: number, pose: GatePose, index: number): number => {
    const before: GatePose | undefined = poses[index];
    return before === undefined ? most : Math.max(most, Math.abs(read(pose) - read(before)));
  }, 0);
}

void test('a gate at rest is shut, barred and dark, and leans when it is looked at', (): void => {
  const rest: GatePose = gatePose(GATE_AT_REST, 4, 0);
  assert.deepEqual([rest.ring, rest.low, rest.high, rest.angle, rest.dawn, rest.clear, rest.mist], [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(rest.eye, GATE_MOTION.walk.from);
  const leaning: GatePose = gatePose(GATE_AT_REST, 4, 1);
  assert.ok(leaning.angle > 0 && leaning.glow > 0 && leaning.seam > 0);
});

void test('the seal turns, then the bars slide, and the leaves only strain until they are let go', (): void => {
  const early: GatePose = gatePose(PRESSED, 0.3, 0);
  assert.ok(early.ring > 0.4 && early.low === 0 && early.high === 0);
  const later: GatePose = gatePose(PRESSED, GATE_MOTION.strain.at, 0);
  assert.ok(later.low > 0.95 && later.high > 0.9 && Math.abs(later.ring - GATE_MOTION.ring.turn) < 0.02);
  for (const pose of frames(PRESSED, 0, 12)) {
    assert.ok(pose.angle <= GATE_MOTION.strain.angle * 1.1, 'a waiting gate stays shut');
    assert.equal(pose.eye, GATE_MOTION.walk.from);
    assert.equal(pose.clear, 0);
  }
  assert.ok(!strainReached(PRESSED, GATE_MOTION.strain.at));
  assert.ok(strainReached(PRESSED, GATE_MOTION.strain.at + GATE_MOTION.strain.holds));
});

void test('nothing in the whole opening jumps from one frame to the next', (): void => {
  for (const times of [PARTED, MISTED]) {
    const poses: readonly GatePose[] = [...frames(PRESSED, 0, 1.1), ...frames(times, 1.1, 4)];
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.angle) < 0.036);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.eye) < 0.36);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.ring) < 0.12);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.low) < 0.13);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.dawn) < 0.05);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.clear) < 0.05);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.mist) < 0.05);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.up) < 0.03);
    assert.ok(largestStep(poses, (pose: GatePose): number => pose.rush) < 0.006);
  }
});

void test('the walk smears the picture only while it moves, and most of all close to the arch', (): void => {
  const poses: readonly GatePose[] = frames(PARTED, 1.1, 6);
  assert.equal(gatePose(PRESSED, 1, 0).rush, 0);
  assert.equal(poses[0]?.rush, 0);
  const most: number = Math.max(...poses.map((pose: GatePose): number => pose.rush));
  assert.ok(most > 0.05 && most <= GATE_MOTION.rush.most);
  const fastest: GatePose | undefined = poses.find((pose: GatePose): boolean => pose.rush === most);
  assert.ok((fastest?.eye ?? GATE_MOTION.walk.from) > -6);
  assert.ok((poses.at(-1)?.rush ?? 1) < 0.001);
});

function speed(at: number): number {
  return gatePose(PARTED, 1.1 + at + FRAME, 0).angle - gatePose(PARTED, 1.1 + at, 0).angle;
}

void test('the leaves start slowly, gather speed and lose it again', (): void => {
  assert.ok(speed(0.02) < speed(0.3) * 0.35);
  assert.ok(speed(1.4) < speed(0.3) * 0.35);
});

void test('the way into the lobby ends clear, and the way into play ends in mist until it is thinned', (): void => {
  const at: number = 1.1 + GATE_MOTION.cross.takes.lobby + FRAME;
  assert.ok(!passed(PARTED, at - 2 * FRAME) && passed(PARTED, at));
  assert.ok(passing(PARTED, 1.1 + GATE_MOTION.cross.passes.lobby + FRAME));
  assert.deepEqual([gatePose(PARTED, at, 0).clear, gatePose(PARTED, at, 0).mist], [1, 0]);
  assert.deepEqual([gatePose(MISTED, at + 5, 0).clear, gatePose(MISTED, at + 5, 0).mist], [0, 1]);
  const thinned: GateTimes = { ...MISTED, thinned: 9 };
  assert.ok(gatePose(thinned, 9, 0).mist === 1 && !settled(thinned, 9));
  assert.ok(settled(thinned, 9 + GATE_MOTION.thin.takes + FRAME));
  assert.equal(gatePose(thinned, 9 + GATE_MOTION.thin.takes, 0).mist, 0);
});

void test('play is asked for on the first frame the mist is full, not later', (): void => {
  const full: number = 1.1 + GATE_MOTION.cross.takes.mist;
  assert.ok(!passed(MISTED, full - FRAME) && passed(MISTED, full + FRAME));
  assert.ok(gatePose(MISTED, full - 3 * FRAME, 0).mist < 1);
  assert.equal(gatePose(MISTED, full + FRAME, 0).mist, 1);
  assert.ok(gatePose(MISTED, 1.1 + GATE_MOTION.cross.passes.mist, 0).mist > 0.6 && passing(MISTED, 1.1 + GATE_MOTION.cross.passes.mist + FRAME));
});

void test('coming back starts past the open gate and ends exactly at rest', (): void => {
  const times: GateTimes = { ...GATE_AT_REST, returned: 2 };
  const first: GatePose = gatePose(times, 2, 0);
  assert.deepEqual([first.clear, first.eye, first.low, first.glow], [1, GATE_MOTION.walk.to, 1, 1]);
  assert.ok(Math.abs(first.angle - GATE_MOTION.swing.angle) < 1e-9);
  const last: GatePose = gatePose(times, 2 + GATE_MOTION.back.takes, 0);
  assert.ok(settled(times, 2 + GATE_MOTION.back.takes + FRAME));
  const home: readonly GatePose[] = frames(times, 2, 2 + GATE_MOTION.back.takes);
  assert.ok(largestStep(home, (pose: GatePose): number => pose.glow) < 0.06 && last.glow < 0.05);
  assert.ok(last.angle < 0.02 && Math.abs(last.eye - GATE_MOTION.walk.from) < 0.4 && last.clear === 0);
});

void test('every lock lands with a knock and the leaves with a heavier one', (): void => {
  assert.equal(gateImpacts(GATE_AT_REST).length, 0);
  const hits = gateImpacts(PARTED);
  assert.equal(hits.length, 4);
  assert.ok(Math.max(...hits.map((hit: { readonly power: number }): number => hit.power)) === GATE_MOTION.shake.part);
});

void test('springs and bars begin still and end where they were sent', (): void => {
  assert.equal(springTo(0, 5), 0);
  assert.ok(springTo(FRAME, 5) < 0.01 && springTo(3, 5) > 0.999);
  assert.ok(springTo(4, 9, 0.8) > 0.999);
  assert.equal(barSlide(0), 0);
  assert.ok(barSlide(2) > 0.999 && barSlide(GATE_MOTION.bars.takes) > 0.999);
});
