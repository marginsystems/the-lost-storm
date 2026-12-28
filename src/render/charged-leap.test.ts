import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, type Object3D, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { createStrikePose, type StrikePose } from './strike-pose.ts';

const SCALE = 1.38;
const WINDUP = 1.87;
const TRAVEL = 0.7;

interface Foot {
  readonly knee: Bone;
  readonly ankle: Bone;
  readonly ball: Bone;
}

interface Fighter {
  readonly root: Group;
  readonly hips: Bone;
  readonly head: Bone;
  readonly shoulder: Bone;
  readonly blade: Bone;
  readonly support: Foot;
  readonly lead: Foot;
  readonly pose: StrikePose;
}

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function fighter(yaw: number): Fighter {
  const root = new Group();
  root.rotation.y = yaw;
  root.scale.setScalar(SCALE);
  const hips = joint(root, 'pelvis', 0, 0.99, 0);
  const back = joint(hips, 'spine_01', 0, 0.11, 0);
  back.rotation.x = -0.5;
  const ribs = joint(back, 'spine_02', 0, 0.16, 0);
  const top = joint(ribs, 'spine_03', 0, 0.18, 0);
  const head = joint(top, 'Head', 0, 0.31, 0);
  const left = joint(top, 'upperarm_l', 0.24, 0, 0);
  const right = joint(top, 'upperarm_r', -0.24, 0, 0);
  const elbow = joint(right, 'lowerarm_r', 0, 0.3, -0.04);
  const hand = joint(elbow, 'hand_r', 0, 0.28, 0);
  const blade = joint(hand, 'blade', 0, 0, -1.2);
  const leg = (side: string, offset: number): Foot => {
    const thigh = joint(hips, 'thigh_' + side, offset, 0, 0);
    const knee = joint(thigh, 'calf_' + side, 0, -0.43, 0.18);
    const ankle = joint(knee, 'foot_' + side, 0, -0.43, -0.18);
    const ball = joint(ankle, 'ball_' + side, 0, -0.08, 0.14);
    return { knee, ankle, ball };
  };
  const support = leg('l', 0.14);
  const lead = leg('r', -0.14);
  const pose = must(createStrikePose({ hips, head, neck: undefined, chest: [ribs, top], upperChest: top, arms: [left, right] }, SCALE, 0), 'slam');
  pose.start('Sword_Slam_Charged', WINDUP, 0.9, true);
  return { root, hips, head, shoulder: right, blade, support, lead, pose };
}

function position(bone: Object3D): Vector3 {
  return bone.getWorldPosition(new Vector3());
}

void test('the charged leap drives through a planted toe and rising heel, leads with a bent knee and unfolds by contact', (): void => {
  for (const yaw of [0, 1.63, -2.1]) {
    const { hips, head, shoulder, support, lead, blade, pose } = fighter(yaw);
    const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const floor = position(support.ball).y;
    const heel = position(support.ankle).y;
    const contact = position(blade);
    const guard = shoulder.quaternion.clone();
    const rest = position(hips);
    const at = position(support.ball).length();
    let time = 0;
    const phase = (t: number): void => {
      const elapsed = WINDUP - (1 - t) * TRAVEL;
      pose.restore();
      pose.apply(elapsed - time, yaw, t, true, true);
      time = elapsed;
    };
    phase(-0.31);
    assert.ok(position(hips).y < rest.y - 0.28);
    assert.ok(position(head).sub(position(hips)).dot(forward) > 0.2);
    assert.ok(Math.abs(position(lead.ball).y - floor) < 1e-6);
    for (const t of [-0.12, -0.06, 0]) {
      phase(t);
      assert.ok(Math.abs(position(support.ball).y - floor) < 1e-6);
      assert.ok(Math.abs(position(support.ball).length() - at) < 1e-6);
    }
    assert.ok(position(support.ankle).y > heel + 0.04);
    assert.ok(position(hips).sub(rest).dot(forward) > 0.15);
    assert.ok(position(lead.ball).y > floor + 0.25);
    assert.ok(shoulder.quaternion.angleTo(guard) > 0.5);
    phase(0.22);
    assert.ok(position(lead.knee).y > position(support.knee).y + 0.35);
    assert.ok(position(support.ball).sub(position(hips)).dot(forward) < -0.35);
    const start = position(lead.ball).sub(position(hips)).dot(forward);
    phase(0.55);
    assert.ok(position(lead.ball).sub(position(hips)).dot(forward) > start + 0.3);
    assert.ok(shoulder.quaternion.angleTo(guard) < 0.2);
    phase(1);
    assert.ok(position(blade).distanceTo(contact) < 1e-6);
    assert.ok(position(hips).distanceTo(rest) < 1e-6);
  }
});

void test('held time repeats the same pose and interruptions release both boots, back and sword', (): void => {
  const yaw = 2.38;
  const { pose, hips, head, support, lead, blade } = fighter(yaw);
  const joints = [hips, head, support.ankle, support.ball, lead.knee, lead.ball, blade];
  const before = joints.map(position);
  for (const hz of [30, 60, 120]) {
    pose.start('Sword_Slam_Charged', WINDUP, 0.9, true);
    let previous = position(blade);
    for (let i = 1; i <= Math.floor(WINDUP * hz); i++) {
      const t = 1 - (WINDUP - i / hz) / TRAVEL;
      pose.restore();
      pose.apply(1 / hz, yaw, t, true, true);
      const now = position(blade);
      assert.ok(now.distanceTo(previous) * hz < 29);
      previous = now;
      const held = joints.map(position);
      pose.restore();
      pose.apply(0, yaw, t, true, true);
      for (const [n, bone] of joints.entries()) assert.ok(position(bone).distanceTo(must(held[n], 'held')) < 1e-6);
    }
    pose.restore();
    pose.start('Sword_Slam_Charged', WINDUP, 0.9, true);
    pose.apply(1.25, yaw, 0.12, true, true);
    pose.reset();
    for (const [n, bone] of joints.entries()) assert.ok(position(bone).distanceTo(must(before[n], 'rest')) < 1e-6);
  }
});

void test('the supporting toe takes the first travel step while the pelvis catches up without moving the root', (): void => {
  for (const yaw of [-2.13, 0.5]) {
    const fixed = fighter(yaw);
    const moving = fighter(yaw);
    for (const body of [fixed, moving]) {
      body.pose.apply(1.1, yaw, -0.1, true, true);
      body.pose.restore();
    }
    const step = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.19);
    moving.root.position.copy(step);
    for (const body of [fixed, moving]) body.pose.apply(0.07, yaw, 0, true, true);
    assert.ok(moving.root.position.equals(step));
    assert.ok(position(moving.support.ball).distanceTo(position(fixed.support.ball)) < 1e-6);
    const shift = position(moving.hips).distanceTo(position(fixed.hips));
    assert.ok(shift > 0.05 && shift < 0.12);
    for (const body of [fixed, moving]) {
      body.pose.restore();
      body.pose.apply(0.28, yaw, 0.4, true, true);
    }
    assert.ok(position(moving.hips).sub(step).distanceTo(position(fixed.hips)) < 1e-6);
    assert.ok(position(moving.blade).sub(step).distanceTo(position(fixed.blade)) < 1e-6);
  }
});
