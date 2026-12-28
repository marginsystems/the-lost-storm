import assert from 'node:assert/strict';
import { AnimationClip, AnimationMixer, Bone, Group, type AnimationAction, type Object3D, Vector3 } from 'three';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { swordStride, type SwordStride } from './sword-stride.ts';

interface Foot {
  readonly thigh: Bone;
  readonly knee: Bone;
  readonly ball: Bone;
}

interface Fighter {
  readonly root: Group;
  readonly left: Foot;
  readonly right: Foot;
  readonly stride: SwordStride;
  readonly action: AnimationAction;
}

function joint(parent: Object3D, name: string, x: number, y: number, z: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  parent.add(bone);
  return bone;
}

function fighter(clip: string, yaw: number): Fighter {
  const root = new Group();
  root.rotation.y = yaw;
  const foot = (side: string, x: number): Foot => {
    const thigh = joint(root, 'thigh_' + side, x, 0.8, 0);
    const knee = joint(thigh, 'calf_' + side, 0, -0.29, 0.45);
    const ankle = joint(knee, 'foot_' + side, 0, -0.29, -0.45);
    return { thigh, knee, ball: joint(ankle, 'ball_' + side, 0, -0.08, 0.125) };
  };
  const left = foot('l', 0.15);
  const right = foot('r', -0.15);
  const action = new AnimationMixer(root).clipAction(new AnimationClip(clip, 1, []));
  return { root, left, right, stride: must(swordStride(root, 1), 'sword stride'), action };
}

function position(node: Object3D): Vector3 {
  return node.getWorldPosition(new Vector3());
}

void test('only the free boot travels into a fast sword stance, arriving before the hit and restoring the sampled pose', (): void => {
  for (const clip of ['Sword_Combo_A', 'Sword_Combo_C']) {
    for (const hz of [30, 60, 120]) {
      const yaw = -1.35;
      const { action, stride, left, right } = fighter(clip, yaw);
      const lead = clip === 'Sword_Combo_A' ? right : left;
      const back = lead === right ? left : right;
      const from = position(lead.ball);
      const support = position(back.ball);
      const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const to = from.clone().addScaledVector(forward, 0.7);
      const marks = { left: to, right: to, weight: 1 };
      stride.start(action, 0.1);
      lead.thigh.position.z += 0.7;
      const original = lead.thigh.quaternion.clone();
      let distance = 0;
      for (let i = 1; i <= hz / 10; i++) {
        stride.restore();
        assert.ok(lead.thigh.quaternion.equals(original));
        stride.track(action);
        stride.apply(0, 0.1 - i / hz, marks);
        const boot = position(lead.ball);
        const travel = boot.clone().sub(from).dot(forward);
        assert.ok(travel >= distance && (travel - distance) * hz < 10);
        assert.ok(Math.abs(boot.y - from.y) < 1e-6);
        assert.ok(position(back.ball).equals(support));
        distance = travel;
      }
      assert.ok(position(lead.ball).distanceTo(to) < 1e-6);
    }
  }
});

void test('a fully extended outgoing knee bends forward and releases on interruption or a motion toggle', (): void => {
  const { action, stride, right } = fighter('Sword_Combo_A', 0);
  right.knee.position.z = 0;
  const ankle = must(right.ball.parent, 'ankle');
  ankle.position.z = 0;
  stride.start(action, 0.12);
  const before = position(right.ball);
  const step = before.clone().add(new Vector3(0, 0, 0.28));
  const feet = { left: step, right: step, weight: 0.2 };
  stride.apply(0, 0.06, feet);
  assert.ok(position(right.knee).z > 0.04);
  assert.ok(position(right.ball).z > before.z + 0.08);
  const held = position(right.ball);
  stride.restore();
  stride.apply(0, 0.06, feet);
  assert.ok(position(right.ball).distanceTo(held) < 1e-6);
  stride.restore();
  stride.track(null);
  stride.track(action);
  stride.apply(0, 0.05, feet);
  assert.ok(position(right.ball).equals(before));
});

void test('an overhead step loads both boots, stays put on a hold and meets the authored impact', (): void => {
  for (const hz of [30, 60, 120]) {
    const { action, stride, left, right } = fighter('Sword_Slam', 0);
    const from = position(right.ball);
    stride.start(action, 0.2, true);
    for (let i = 1; i <= hz / 5; i++) {
      stride.restore();
      if (i === hz / 10) {
        left.thigh.position.z -= 0.35;
        right.thigh.position.z += 0.35;
      }
      stride.track(action, 1 / hz);
      stride.apply(0, undefined, undefined);
      const at = position(right.ball);
      assert.ok(Math.abs(at.y - from.y) < 1e-6);
      assert.ok(Math.abs(at.z + position(left.ball).z - 2 * from.z) < 1e-6);
      if (i === hz / 10) {
        assert.ok(at.z > from.z && at.z < from.z + 0.2);
        stride.restore();
        stride.track(action, 0);
        stride.apply(0, undefined, undefined);
        assert.ok(position(right.ball).distanceTo(at) < 1e-6);
      }
    }
    assert.ok(Math.abs(position(right.ball).z - from.z - 0.35) < 1e-6);
  }
});

void test('a planted shoe, a teleport and a reversed or unrelated swing keep the authored feet', (): void => {
  for (const clip of ['Sword_Combo_A', 'Sword_Combo_B', 'Sword_Slam']) {
    const { action, stride, root, right } = fighter(clip, 0);
    if (clip === 'Sword_Combo_A') right.thigh.position.y -= 0.1;
    stride.start(action, 0.15);
    const mark = new Vector3(0.4, 0.15, 0.4);
    const feet = { left: mark, right: mark, weight: 0.5 };
    const at = position(right.ball);
    stride.apply(0, 0.08, feet);
    assert.ok(position(right.ball).equals(at));
    stride.restore();
    root.position.x += 3;
    right.thigh.position.y += 0.1;
    const warped = position(right.ball);
    stride.apply(0, 0.06, feet);
    assert.ok(position(right.ball).equals(warped));
  }
});
