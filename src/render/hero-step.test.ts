import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Bone, Group, Quaternion, Vector3, type Object3D } from 'three';
import { must } from '../../test/support.ts';
import type { ActorPose } from './actor-pose.ts';
import { createHeroStep, recoverySpan, type HeroStep } from './hero-step.ts';
import { stepSiblings } from './step-siblings.ts';
import { strideContact } from './stride-contact.ts';

const RUN: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'stride', gait: 6, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };

function bone(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const child: Bone = new Bone();
  child.name = name;
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function fighter(): { root: Group; hips: Bone; waist: Bone; step: HeroStep; wrist: Bone } {
  const root: Group = new Group();
  const hips = bone(root, 'pelvis', 0, 1, 0);
  const waist = bone(hips, 'spine', 0, 0.1, 0);
  const chest = bone(waist, 'chest', 0, 0.16, 0);
  const head = bone(chest, 'Head', 0, 0.24, 0);
  const arm = bone(chest, 'upperarm_l', 0.18, 0.14, 0);
  const elbow = bone(arm, 'lowerarm_l', 0.04, -0.31, -0.2);
  const wrist = bone(elbow, 'hand_l', 0, -0.28, 0.2);
  const step = must(createHeroStep(root, { hips, chest: [waist, chest], upperChest: chest, head, neck: undefined, arms: [arm] }, 1), 'step');
  return { root, hips, waist, step, wrist };
}

void test('a shove draws up the lead knee while the rear boot reaches for ground and the shoulders turn first', (): void => {
  const { step, hips, waist } = fighter();
  const pose: ActorPose = { ...RUN, gait: 0, motion: 'knocked', recoilBearing: 2, knockTime: 0.4 };
  for (let i: number = 0; i < 16; i++) {
    step.restore();
    step.step(pose, 1 / 60, 0, 0, false, 0, 0, true);
    if (i === 2) assert.ok(waist.quaternion.y > 0.1 && hips.position.y > 0.95 && step.shape.right.y > 0.09);
  }
  assert.ok(hips.position.y < 0.87 && step.shape.left.y > 0.24 && step.shape.right.y < 0.01);
  assert.ok(step.shape.left.z - step.shape.right.z > 0.24);
  step.restore();
  assert.ok(Math.abs(hips.position.y - 1) < 1e-6);
  assert.equal(waist.quaternion.w, 1);
  for (let i: number = 0; i < 9; ++i) {
    step.step(RUN, 1 / 60, 0, 0, false, 0, 0, true);
    if (i === 0) assert.ok(hips.position.y < 0.87);
    step.restore();
  }
  assert.equal(step.shape.plant, 0);
});

void test('the trailing foot steps through the return to guard after a reversing slash', (): void => {
  const { root, step } = fighter();
  const strike = new AnimationMixer(root).clipAction(new AnimationClip('Sword_Combo_B', 1, []));
  strike.setEffectiveWeight(0.5).play();
  step.start('attack_b', strike);
  const idle: ActorPose = { ...RUN, gait: 0, motion: 'still' };
  step.step({ ...idle, busy: true }, 1 / 60, 0, 0, false, 0, 0, true);
  assert.ok((step.shape.gather ?? 0) < 0.001);
  step.step(idle, 1 / 60, 0, 0, true, 0, 0, true);
  assert.ok((step.shape.gather ?? 0) > 0.1);
  strike.enabled = false;
  step.step(idle, 1 / 60, 0, 0, true, 0, 0, true);
  assert.equal(step.shape.gather, 0);
});

void test('the push gathers, anticipates the last step, sinks on braking, then releases its hips and chest', (): void => {
  for (const hz of [30, 60, 120]) {
    const { step, hips, waist } = fighter();
    const advance = (pose: ActorPose): void => {
      step.restore();
      step.step(pose, 1 / hz, 0, 0, true, 0, 0, true);
    };
    for (let i: number = 1; i <= hz / 10; i++) advance({ ...RUN, gait: 60 * i / hz });
    assert.ok(hips.position.y < 0.94 && hips.position.z > 0.05);
    assert.ok(waist.rotation.x > 0);
    for (let i: number = 0; i < hz; i++) advance(RUN);
    assert.ok(hips.position.equals(new Vector3(0, 1, 0)));
    for (let i: number = 0; i < hz / 10; i++) advance({ ...RUN, stoppingIn: 0.13 - i / hz });
    assert.ok(hips.position.y < 0.93 && hips.position.z < -0.04);
    assert.ok(waist.rotation.x < 0);
    for (let i: number = 0; i < hz; i++) advance({ ...RUN, motion: 'still', gait: 0 });
    assert.ok(hips.position.equals(new Vector3(0, 1, 0)));
    assert.ok(waist.quaternion.equals(new Quaternion()));
  }
});

void test('lateral travel unloads each boot in turn and a cut clears the next step', (): void => {
  for (const dir of [-1, 1]) {
    const { step, hips } = fighter();
    const advance = (x: number): number => {
      step.restore();
      step.step({ ...RUN, pos: { x, z: 0 } }, 1 / 60, 0, 0, true, 0, 0, true);
      return step.shape.stepOver;
    };
    let lift: number = 0;
    for (let frame: number = 1; frame <= 15; frame++) {
      lift = advance(frame * dir * 0.05);
      if (frame === 5) assert.ok(lift > 0.07);
    }
    assert.ok(lift < -0.08);
    assert.ok(hips.position.x * dir > 0.07);
    assert.equal(advance(12), 0);
    assert.equal(step.shape.plant, 0);
    assert.ok(hips.position.equals(new Vector3(0, 1, 0)));
  }
});

void test('roll wrist catches on the floor, stays put under the body, and releases cleanly on an interruption', (): void => {
  const { step, root, hips, wrist } = fighter();
  hips.position.y = 0.34;
  root.position.y = 2;
  const hand: Quaternion = wrist.quaternion.clone();
  const roll = new AnimationMixer(root).clipAction(new AnimationClip('Roll', 1, []));
  roll.play();
  roll.time = 0.59;
  step.start('roll', roll);
  step.step(RUN, 1 / 60, 0, 0, false, 0, 2, true);
  const palm: Vector3 = wrist.getWorldPosition(new Vector3());
  assert.ok(Math.abs(palm.y - 2.113) < 1e-5);
  step.restore();
  root.position.z += 0.04;
  step.step(RUN, 1 / 60, 0, 0, false, 0, 2, true);
  assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(palm) < 1e-5);
  step.restore();
  assert.equal(hips.position.y, 0.34);
  assert.ok(wrist.quaternion.equals(hand));
  roll.enabled = false;
  step.step(RUN, 1 / 60, 0, 0, false, 0, 2, true);
  assert.equal(step.shape.brace, 0);
  assert.equal(recoverySpan('Roll', 0.16), 0.52);
  assert.equal(recoverySpan('Cleave', 0.16), 0.16);
});

void test('Shoulder Through catches on both roll rigs and leaves a sliding attack on its own motion', (): void => {
  for (const [name, phase, expected] of [['Roll', 0.6, true], ['mage_dodge_roll', 0.88, true], ['slide_attack', 0.6, false]] as const) {
    const { step, root, hips } = fighter();
    const move = new AnimationMixer(root).clipAction(new AnimationClip(name, 1, [])).play();
    move.time = phase;
    step.start('roll_dodge_roll_shoulder', move);
    step.step(RUN, 1 / 60, 0, 0, false, 0, 0, true);
    assert.equal(step.shape.brace > 0.9, expected);
    assert.equal(hips.position.y < 0.9, expected);
    step.restore();
    assert.equal(hips.position.y, 1);
  }
});

void test('separate Mage rig roots follow the hips, shoulders, head and wrist and restore without drift', (): void => {
  const root: Group = new Group();
  root.rotation.set(-1.57, 0.2, 0.48);
  root.scale.setScalar(1.32);
  root.position.set(2, 0.35, 4);
  const hips = bone(root, 'DEF-spine', 0, 1, 0);
  const chest = bone(hips, 'DEF-spine002', 0, 0.4, 0);
  const head = bone(chest, 'DEF-spine006', 0, 0.2, 0);
  const arm = bone(root, 'DEF-upper_armL', 0.19, 1.38, 0);
  const hand = bone(arm, 'DEF-handL', 0, -0.54, 0.1);
  const weapon = bone(root, 'DEF-wep_handl', 0.195, 0.84, 0.112);
  const leg = bone(root, 'DEF-thighR', -0.1, 0.98, 0);
  const hair = bone(root, 'DEF-hairroot', 0, 1.58, -0.09);
  const cloth = bone(root, 'DEF-skirt_back_chain_al001', 0.05, 0.8, -0.09);
  const branches = must(stepSiblings(hips, chest, head), 'separate limb roots');
  const links = [[arm, chest], [weapon, hand], [leg, hips], [hair, head], [cloth, hips]] as const;
  const base = links.map(([part, driver]): Vector3 => driver.worldToLocal(part.getWorldPosition(new Vector3())));
  const original = arm.position.clone();
  branches.sample();
  hips.position.set(0.05, 0.7, 0.12);
  chest.rotation.x = 0.45;
  head.rotation.y = -0.35;
  branches.follow();
  hand.rotation.z = 0.42;
  branches.grip();
  for (const [i, [part, driver]] of links.entries()) {
    const after: Vector3 = driver.worldToLocal(part.getWorldPosition(new Vector3()));
    assert.ok(after.distanceTo(must(base[i], 'original attachment')) < 1e-6);
  }
  branches.restore();
  assert.ok(arm.position.equals(original));
  assert.ok(arm.quaternion.equals(new Quaternion()));
});

void test('a strike keeps its lead boot clear after the running weight has faded, then frees it in flight', (): void => {
  const { root, hips, step } = fighter();
  const leg = bone(hips, 'thigh_l', 0.14, -0.015, 0);
  const knee = bone(leg, 'calf_l', 0, -0.48, 0.18);
  const foot = bone(knee, 'foot_l', 0, -0.46, -0.18);
  const tip = bone(foot, 'ball_l', 0, -0.086, 0.16);
  const contact = strideContact(root, 1, true);
  const action = new AnimationMixer(root).clipAction(new AnimationClip('Overhead', 1, []));
  action.play();
  step.start('slam', action);
  const sample = (): Vector3 => {
    step.step(RUN, 1 / 60, 0, 0, false, 0, 0, true);
    contact.apply(0, 1 / 60, 0, 0, step.shape);
    const position = tip.getWorldPosition(new Vector3());
    contact.restore();
    step.restore();
    return position;
  };
  const at = sample();
  assert.ok(at.y >= 0.011);
  root.position.z = 0.065;
  assert.ok(sample().distanceTo(at) < 1e-6);
  root.position.y = 0.5;
  assert.ok(sample().y > 0.45);
  action.enabled = false;
  sample();
  assert.equal(step.shape.plant, 0);
});

void test('the braking pivot draws a trailing boot under the hips, plants it, then lifts to change support', (): void => {
  for (const hz of [30, 60, 120]) {
    const { root, hips, step } = fighter();
    const leg = bone(hips, 'thigh_r', -0.1, 0, 0);
    const knee = bone(leg, 'calf_r', 0, -0.5, -0.15);
    const foot = bone(knee, 'foot_r', 0, -0.3, -0.43);
    const tip = bone(foot, 'ball_r', 0, -0.076, 0.09);
    const contact = strideContact(root, 1, true);
    const pose: ActorPose = { ...RUN, motion: 'still', gait: 0 };
    const mark: Vector3 = new Vector3();
    for (let n: number = 1; n <= hz / 4; n++) {
      contact.restore();
      step.restore();
      const yaw: number = 10 * n / hz;
      root.rotation.y = yaw;
      step.step(pose, 1 / hz, yaw - 10 / hz, yaw, true, 0, 0, true);
      contact.apply(0, 1 / hz, 0, 0, step.shape);
      const at = tip.getWorldPosition(new Vector3());
      if (n === hz / 10) {
        assert.ok(Math.hypot(at.x, at.z) < 0.32 && at.y < 0.07);
        mark.copy(at);
      }
      if (n === hz / 10 + 1) assert.ok(at.distanceTo(mark) < 0.01);
      if (n >= hz * 0.22) assert.ok(at.y > 0.13);
    }
  }
});
