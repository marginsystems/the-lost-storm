import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Quaternion, Vector3 } from 'three';
import { createHeroDrive } from './hero-drive.ts';

void test('the gaze leads the shoulder around a corner at different frame rates', (): void => {
  for (const fps of [30, 60, 120]) {
    for (const direction of [-1, 1]) {
      const root: Group = new Group();
      const upperChest: Bone = new Bone();
      const head: Bone = new Bone();
      root.add(upperChest);
      upperChest.add(head);
      const drive = createHeroDrive({ upperChest, head });
      for (let frame: number = 0; frame < fps / 10; frame++) {
        drive.restore();
        drive.step(1 / fps, 0, direction * 10 / fps, true, false);
      }
      assert.ok(head.rotation.y * direction > 0.28);
      assert.ok(upperChest.rotation.y * direction > 0.16);
      assert.ok(Math.abs(head.rotation.y) > Math.abs(upperChest.rotation.y));
      drive.restore();
      assert.ok(head.quaternion.equals(new Quaternion()));
      assert.ok(upperChest.quaternion.equals(new Quaternion()));
    }
  }
});

void test('a strike gathers, meets the authored weapon socket on contact and follows through across a restart', (): void => {
  const root: Group = new Group();
  const upperChest: Bone = new Bone();
  const hand: Bone = new Bone();
  root.add(upperChest);
  upperChest.add(hand);
  hand.position.set(0.1, 0.2, 0.65);
  const socket: Vector3 = hand.getWorldPosition(new Vector3());
  const drive = createHeroDrive({ upperChest, head: undefined });
  drive.start('slam', 0.4, 0.3);
  drive.step(0.24, 0, 0, false, true);
  assert.ok(upperChest.rotation.x < -0.12);
  const before: Quaternion = upperChest.quaternion.clone();
  drive.restore();
  drive.start('attack_b', 0.21, 0.3);
  drive.step(0, 0, 0, false, true);
  assert.ok(upperChest.quaternion.angleTo(before) < 1e-6);
  drive.restore();
  drive.step(0.21, 0, 0, false, true);
  assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(socket) < 1e-6);
  drive.restore();
  drive.step(0.08, 0, 0, false, true);
  assert.ok(upperChest.rotation.x > 0.05);
  drive.restore();
  drive.step(0.2, 0, 0, false, true);
  assert.ok(upperChest.quaternion.equals(new Quaternion()));
});
