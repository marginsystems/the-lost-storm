import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import type { ActorPose } from './actor-pose.ts';
import { createHeroStep } from './hero-step.ts';

const DASH: ActorPose = { pos: { x: 0, z: 0 }, motion: 'dash', gait: 0, busy: true, facing: 0, knockTime: 0, deadTime: 0, held: false, beat: null };
const FLOOR = 3;

function tumble(scale: number, clip: string): { pose: (phase: number, lift: number, weight?: number) => number } {
  const root = new Group();
  root.position.set(2, FLOOR, -4);
  root.rotation.y = 0.5;
  root.scale.setScalar(scale);
  const hips = new Bone();
  hips.name = 'DEF-spine';
  const thigh = new Bone();
  thigh.name = 'DEF-thighL';
  root.add(hips, thigh);
  const step = must(createHeroStep(root, { hips, chest: [], upperChest: undefined, arms: [], neck: undefined, head: undefined }, scale), 'hero step');
  const action = new AnimationMixer(root).clipAction(new AnimationClip(clip, 1, [])).play();
  step.start('roll', action);
  return {
    pose(phase: number, lift: number, weight: number = 1): number {
      hips.position.set(0, lift, 0);
      thigh.position.set(0.1, lift - 0.04, 0);
      const start = hips.getWorldPosition(new Vector3());
      action.time = phase;
      action.setEffectiveWeight(weight);
      step.step(DASH, 1 / 60, root.rotation.y, root.rotation.y, false, 0, FLOOR, true);
      const hip = hips.getWorldPosition(new Vector3());
      const leg = thigh.getWorldPosition(new Vector3());
      assert.ok(Math.abs(hip.y - leg.y - 0.04 * scale) < 1e-6);
      assert.ok(Math.hypot(hip.x - start.x, hip.z - start.z) < 1e-6);
      step.restore();
      assert.equal(hips.position.y, lift);
      assert.equal(thigh.position.y, lift - 0.04);
      return (hip.y - FLOOR) / scale;
    },
  };
}

void test('the tuck rolls off the shoulder without a second takeoff and keeps the whole pelvis together', (): void => {
  for (const scale of [0.8, 1, 1.3]) {
    const { pose } = tumble(scale, 'mage_dodge_roll');
    const shoulder = pose(0.558, 0.68);
    const turn = pose(0.598, 1.024);
    const back = pose(0.64, 1.169);
    assert.ok(Math.abs(shoulder - 0.68) < 1e-6);
    assert.ok(turn <= shoulder + 0.01 && turn >= 0.64);
    assert.ok(back > 0.53 && back < turn);
    assert.ok(Math.abs(pose(0.64, 0.46) - 0.46) < 1e-6);
    assert.ok(Math.abs(pose(0.64, 1.169, 0.5) - (1.169 + back) / 2) < 1e-6);
    assert.ok(Math.abs(pose(0.64, 1.169, 0) - 1.169) < 1e-6);
  }
});

void test('the tucked arc leaves the dive, other attacks and the start of the roll alone', (): void => {
  for (const clip of ['Roll', 'Sword_Combo_A', 'mage_dodge_roll']) {
    const { pose } = tumble(1, clip);
    assert.ok(Math.abs(pose(0.44, 1.16) - 1.16) < 1e-6);
    if (clip !== 'mage_dodge_roll') assert.ok(Math.abs(pose(0.49, 1.16) - 1.16) < 1e-6);
  }
});
