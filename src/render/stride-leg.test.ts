import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion, Vector3, type Object3D } from 'three';
import { strideContact } from './stride-contact.ts';
import { strideLeg } from './stride-leg.ts';

function bone(parent: Object3D, name: string, y: number, z: number): Bone {
  const child: Bone = new Bone();
  child.name = name;
  child.position.set(0, y, z);
  parent.add(child);
  return child;
}

void test('a toe stays level as the hip advances, the foot keeps its pitch and the sampled pose is restored', (): void => {
  const root: Group = new Group();
  root.rotation.y = 0.63;
  root.scale.setScalar(1.2);
  const thigh: Bone = bone(root, 'thigh_l', 0.91, 0);
  const knee: Bone = bone(thigh, 'calf_l', -0.44, 0.225);
  const foot: Bone = bone(knee, 'foot_l', -0.41, -0.225);
  const toe: Bone = bone(foot, 'ball_l', -0.036, 0.116);
  knee.rotation.y = -0.1;
  const at: Vector3 = toe.getWorldPosition(new Vector3());
  const ankle: Quaternion = foot.getWorldQuaternion(new Quaternion());
  const source: Quaternion = knee.quaternion.clone();
  const contact = strideContact(root, 1, true);
  contact.apply(0, 1 / 60, 1, 0);
  for (let frame: number = 1; frame <= 8; frame++) {
    contact.restore();
    assert.ok(knee.quaternion.equals(source));
    root.position.set(0.006 * frame, 0, 0.01 * frame);
    contact.apply(0, 1 / 60, 1, 0);
    assert.ok(toe.getWorldPosition(new Vector3()).distanceTo(at) < 1e-6);
    assert.ok(foot.getWorldQuaternion(new Quaternion()).angleTo(ankle) < 1e-6);
  }
  contact.restore();
  root.position.x += 3;
  contact.apply(0, 1 / 60, 1, 0);
  assert.ok(knee.quaternion.equals(source));
});

void test('a Mage plant leaves both twist joints alone and keeps the toe and the boot aligned', (): void => {
  const root: Group = new Group();
  const thigh: Bone = bone(root, 'DEF-thighL', 0.91, 0);
  const upper: Bone = bone(thigh, 'DEF-thighL001', -0.21, 0.1);
  const knee: Bone = bone(upper, 'DEF-shinL', -0.23, 0.125);
  const lower: Bone = bone(knee, 'DEF-shinL001', -0.21, -0.11);
  const foot: Bone = bone(lower, 'DEF-footL', -0.2, -0.115);
  const toe: Bone = bone(foot, 'DEF-toeL', -0.04, 0.1);
  upper.rotation.y = 0.13;
  lower.rotation.y = -0.19;
  const at: Vector3 = toe.getWorldPosition(new Vector3());
  const ankle: Quaternion = foot.getWorldQuaternion(new Quaternion());
  const twists: Quaternion[] = [upper.quaternion.clone(), lower.quaternion.clone()];
  const contact = strideContact(root, 1, true);
  contact.apply(0, 1 / 60, 1, 0);
  contact.restore();
  root.position.z += 0.095;
  contact.apply(0, 1 / 60, 1, 0);
  assert.ok(toe.getWorldPosition(new Vector3()).distanceTo(at) < 1e-6);
  assert.ok(foot.getWorldQuaternion(new Quaternion()).angleTo(ankle) < 1e-6);
  assert.deepEqual([upper.quaternion.toArray(), lower.quaternion.toArray()], twists.map((q: Quaternion): number[] => q.toArray()));
});

void test('an unreachable anchor cannot stretch a limb or flip a straight knee', (): void => {
  const root: Group = new Group();
  const thigh: Bone = bone(root, 'thigh_l', 1, 0);
  const knee: Bone = bone(thigh, 'calf_l', -0.5, 0);
  const foot: Bone = bone(knee, 'foot_l', -0.5, 0);
  const leg = strideLeg(thigh, knee, foot);
  assert.equal(leg.place(new Vector3(0.1, 0, 0), 1), false);
  knee.rotation.x = 0.5;
  assert.equal(leg.place(new Vector3(1, 0, 1), 1), true);
  const reach: number = foot.getWorldPosition(new Vector3()).distanceTo(thigh.getWorldPosition(new Vector3()));
  assert.ok(Math.abs(reach - 1) < 1e-6);
  assert.equal(foot.position.length(), 0.5);
  assert.equal(knee.position.length(), 0.5);
});
