import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Vector3 } from 'three';
import type { ZoneWake } from '../../sim/content/story-types.ts';
import { wakeLength, wakeStage } from '../../sim/world/wake.ts';
import type { WakeHand } from './wake-hand.ts';
import { createWakeHand, wakeHandWeight } from './wake-hand.ts';
import { wakePose } from './wake-pose.ts';

const PLAN: ZoneWake = { still: 0.25, stir: 0.45, rise: 2.2, front: 0.18, settle: 0.65, hurry: 0.9 };
const STEP: number = 1 / 60;

function contactAt(elapsed: number): number {
  return wakeHandWeight(wakePose(wakeStage(PLAN, elapsed), elapsed).share);
}

interface ContactDuration {
  readonly frames: number;
  readonly standing: number;
  readonly time: number;
}

function sampleWake(hurry: boolean): ContactDuration {
  const length: number = wakeLength(PLAN);
  let elapsed: number = 0;
  let time: number = 0;
  let rate: number = 1;
  let frames: number = 0;
  let standing: number = 0;
  while (elapsed < length) {
    if (hurry && rate === 1 && elapsed >= PLAN.still) rate = Math.max(1, (length - elapsed) / PLAN.hurry);
    if (contactAt(elapsed) === 1) frames += 1;
    if (wakePose(wakeStage(PLAN, elapsed), elapsed).standing) {
      assert.equal(contactAt(elapsed), 0);
      standing += 1;
    }
    elapsed += STEP * rate;
    time += STEP;
  }
  return { frames, standing, time };
}

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Object3D {
  const bone: Object3D = new Object3D();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function worldOf(bone: Object3D): Vector3 {
  return bone.getWorldPosition(new Vector3());
}

function palmOf(hand: Object3D, index: Object3D, pinky: Object3D): Vector3 {
  const wrist: Vector3 = worldOf(hand);
  return wrist.clone().addScaledVector(worldOf(index).sub(wrist).add(worldOf(pinky).sub(wrist)), 0.29);
}

void test('the hand supports the seated pose and releases before the end of the rise', (): void => {
  assert.equal(wakeHandWeight(0.08), 0);
  assert.equal(wakeHandWeight(0.28), 1);
  assert.equal(wakeHandWeight(0.56), 0);
  assert.equal(wakeHandWeight(1), 0);
});

void test('stepped regular and hurried wakes hold the support and hand off without arm correction', (): void => {
  const usual: ContactDuration = sampleWake(false);
  const hurried: ContactDuration = sampleWake(true);
  assert.ok(usual.frames >= 50);
  assert.ok(hurried.frames >= 10 && hurried.frames < usual.frames);
  assert.ok(usual.standing > 0 && hurried.standing > 0);
  assert.ok(Math.abs(usual.time - wakeLength(PLAN)) <= STEP);
  assert.ok(hurried.time <= PLAN.still + PLAN.hurry + 2 * STEP + 1e-8);
  assert.equal(contactAt(2.215), 1);
});

void test('a reachable support palm plants level without stretching either arm segment and restores the authored pose', (): void => {
  const root: Object3D = new Object3D();
  root.position.set(3, 0.08, -2);
  root.rotation.y = 0.5;
  root.scale.setScalar(1.15);
  const upper: Object3D = joint(root, 'upperarm_l', 0, 0.34, 0);
  const lower: Object3D = joint(upper, 'lowerarm_l', 0.18, -0.21, 0.075);
  const hand: Object3D = joint(lower, 'hand_l', -0.14, -0.015, 0.19);
  const index: Object3D = joint(hand, 'index_01_l', 0.08, -0.015, 0.03);
  const pinky: Object3D = joint(hand, 'pinky_01_l', 0.065, 0.01, -0.045);
  hand.rotation.z = 0.19;
  const palm: Vector3 = palmOf(hand, index, pinky);
  const upperLength: number = worldOf(upper).distanceTo(worldOf(lower));
  const lowerLength: number = worldOf(lower).distanceTo(worldOf(hand));
  const rotations: readonly number[][] = [upper.quaternion.toArray(), lower.quaternion.toArray(), hand.quaternion.toArray()];
  const plant: WakeHand | null = createWakeHand(root);
  assert.ok(plant !== null);
  const floor: number = 0.09;
  assert.ok(palm.y > floor + 0.05);

  plant.plant(floor, 1);
  const grounded: Vector3 = palmOf(hand, index, pinky);
  assert.ok(grounded.y >= floor && grounded.y < floor + 0.06, String(grounded.y));
  assert.ok(Math.hypot(grounded.x - palm.x, grounded.z - palm.z) < 1e-8);
  assert.ok(Math.abs(worldOf(upper).distanceTo(worldOf(lower)) - upperLength) < 1e-8);
  assert.ok(Math.abs(worldOf(lower).distanceTo(worldOf(hand)) - lowerLength) < 1e-8);
  assert.ok(Math.abs(worldOf(index).y - worldOf(pinky).y) < 1e-8);

  plant.restore();
  assert.deepEqual([upper.quaternion.toArray(), lower.quaternion.toArray(), hand.quaternion.toArray()], rotations);
  assert.ok(palmOf(hand, index, pinky).distanceTo(palm) < 1e-8);
});

void test('the hand contact blends smoothly at both ends of its authored window', (): void => {
  const step: number = 0.005;
  let before: number = wakeHandWeight(0);
  for (let index: number = 1; index <= 200; index += 1) {
    const now: number = wakeHandWeight(index * step);
    assert.ok(now >= 0 && now <= 1);
    assert.ok(Math.abs(now - before) < 0.12);
    before = now;
  }
});
