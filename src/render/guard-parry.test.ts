import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, type Object3D, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { guardParry, type GuardParry } from './guard-parry.ts';
import { guardWeight } from './guard-weight.ts';

interface Fighter {
  readonly root: Group;
  readonly arm: Bone;
  readonly chest: Bone;
  readonly hand: Bone;
  readonly blade: Bone;
  readonly parry: GuardParry;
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
  const chest = joint(root, 'spine_03', 0, 1.75, 0.35);
  joint(chest, 'EnemyMantle', 0, 0.1, -0.1);
  const arm = joint(chest, 'upperarm_r', -0.28, 0, 0.02);
  const elbow = joint(arm, 'lowerarm_r', -0.42, -0.08, 0.04);
  const hand = joint(elbow, 'hand_r', -0.08, 0.02, 0.4);
  const blade = joint(hand, 'blade', 1.24, -0.2, 1.06);
  return { root, chest, arm, hand, blade, parry: must(guardParry(root), 'parry') };
}

function position(node: Object3D): Vector3 {
  return node.getWorldPosition(new Vector3());
}

void test('a frontal blow rolls the wrist first and takes the extended blade back without moving the chest or grip', (): void => {
  for (const yaw of [0, 2.35, -2.8]) {
    for (const hz of [30, 60, 120]) {
      const { chest, arm, hand, blade, root } = fighter(yaw);
      const weight = must(guardWeight(root, 1), 'weight');
      const torso = position(chest);
      const shoulder = position(arm);
      const socket = blade.position.clone();
      const tip = position(blade);
      const wrist = hand.quaternion.clone();
      const stance = arm.quaternion.clone();
      const force = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      weight.apply(0, 0.5);
      weight.strike(force.x, force.z, 0.7, 1);
      let retreat = 0;
      let drop = 0;
      for (let i = 1; i <= hz / 2; ++i) {
        weight.restore();
        weight.step(1 / hz);
        weight.apply(0, 0.5 - i / hz);
        const point = position(blade);
        assert.ok(position(chest).equals(torso));
        assert.ok(position(arm).equals(shoulder));
        assert.ok(blade.position.equals(socket));
        assert.ok(point.y > 0.25);
        if (i === hz / 30) assert.ok(hand.quaternion.angleTo(wrist) > 2 * arm.quaternion.angleTo(stance));
        retreat = Math.max(retreat, point.clone().sub(tip).dot(force));
        drop = Math.max(drop, tip.y - point.y);
        if (i / hz > 0.21) assert.ok(point.distanceTo(tip) < 1e-6);
      }
      assert.ok(retreat > 0.6 && drop > 0.65);
      assert.ok(position(blade).distanceTo(tip) < 1e-6);
    }
  }
});

void test('the parry follows the sweep clock through hit holds and ends before outgoing contact', (): void => {
  const { parry, blade } = fighter(0);
  const rest = position(blade);
  const force = new Vector3(0, 0, -1);
  parry.apply(0.18);
  parry.strike(force, 0.7);
  parry.apply(0.14);
  const held = position(blade);
  assert.ok(held.distanceTo(rest) > 0.2);
  parry.restore();
  parry.apply(0.14);
  assert.ok(position(blade).distanceTo(held) < 1e-6);
  parry.restore();
  parry.apply(0.08);
  assert.ok(position(blade).distanceTo(rest) < 1e-6);
  parry.strike(force, 0.9);
  parry.apply(0.02);
  assert.ok(position(blade).distanceTo(rest) < 1e-6);
  parry.apply(0);
  assert.ok(position(blade).distanceTo(rest) < 1e-6);
});

void test('a tucked blade, unrelated actions, interruptions and a reused enemy leave the original sword path intact', (): void => {
  const { hand, blade, parry } = fighter(0);
  const force = new Vector3(0, 0, -1);
  const rest = position(blade);
  parry.strike(force, 1);
  parry.apply(undefined);
  assert.ok(position(blade).equals(rest));
  const extended = hand.position.clone();
  hand.position.set(0.4, 0, -0.05);
  const tucked = position(blade);
  parry.apply(0.6);
  parry.strike(force, 1);
  parry.apply(0.55);
  assert.ok(position(blade).equals(tucked));
  hand.position.copy(extended);
  parry.strike(force, 1);
  parry.apply(0.47);
  assert.ok(position(blade).distanceTo(rest) > 0.2);
  parry.reset();
  parry.apply(0.45);
  assert.ok(position(blade).distanceTo(rest) < 1e-6);
  parry.strike(force, 1);
  parry.apply(undefined);
  parry.apply(0.4);
  assert.ok(position(blade).distanceTo(rest) < 1e-6);
  assert.equal(guardParry(new Group()), null);
});
