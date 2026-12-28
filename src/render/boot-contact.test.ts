import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { bootContact } from './boot-contact.ts';

interface Leg {
  readonly hip: Group;
  readonly ankle: Group;
  heel(): Vector3;
}

function leg(root: Group, side: 'l' | 'r', height: number): Leg {
  const hip = new Group();
  const knee = new Group();
  const ankle = new Group();
  const toe = new Group();
  hip.name = 'thigh_' + side;
  knee.name = 'calf_' + side;
  ankle.name = 'foot_' + side;
  toe.name = 'ball_' + side;
  hip.position.set(side === 'l' ? 0.17 : -0.17, 0.995 + height, 0);
  knee.position.set(0, -0.45, 0.28);
  ankle.position.set(0, -0.45, -0.28);
  ankle.rotation.x = Math.PI / 2;
  toe.position.y = 0.159;
  root.add(hip);
  hip.add(knee);
  knee.add(ankle);
  ankle.add(toe);
  return { hip, ankle, heel: (): Vector3 => ankle.localToWorld(new Vector3(0, 0.012, 0.095)) };
}

function close(actual: Vector3, expected: Vector3): void {
  assert.ok(actual.distanceTo(expected) < 1e-6, `${actual.toArray().join(',')} != ${expected.toArray().join(',')}`);
}

for (const scale of [1, 1.38]) {
  void test(`a turned guard of scale ${scale} bends a buried leg without moving the lifted foot or losing its sampled pose`, (): void => {
    const root = new Group();
    root.scale.setScalar(scale);
    root.rotation.y = -1.51;
    root.position.set(-5, 0.7, 4);
    const left = leg(root, 'l', -0.131);
    const right = leg(root, 'r', 0.14);
    const boots = bootContact(root, scale);
    assert.ok(boots);
    const low = left.heel();
    const high = right.heel();
    const pitch = left.ankle.getWorldQuaternion(left.ankle.quaternion.clone());
    boots.apply(root.position.y, true, 1 / 60);
    close(left.heel(), low.clone().setY(root.position.y + 0.006 * scale));
    close(right.heel(), high);
    assert.ok(left.ankle.getWorldQuaternion(pitch.clone()).angleTo(pitch) < 1e-6);
    boots.restore();
    close(left.heel(), low);
    close(right.heel(), high);
  });
}

void test('a braced strike takes weight on both feet but an airborne stride or leap retains its lift', (): void => {
  const root = new Group();
  const left = leg(root, 'l', 0.075);
  const right = leg(root, 'r', 0.075);
  const boots = bootContact(root, 1);
  assert.ok(boots);
  const before = left.heel();
  boots.apply(0, true, 1 / 60);
  close(left.heel(), before.clone().setY(0.006));
  assert.ok(Math.abs(right.heel().y - 0.006) < 1e-6);
  boots.restore();
  boots.apply(0, false, 1 / 60);
  close(left.heel(), before);
  boots.restore();
  root.position.y += 0.4;
  boots.apply(0, true, 1 / 60);
  close(left.heel(), before.clone().setY(0.475));
});

for (const hz of [30, 60, 120]) {
  void test(`a heel sweeping across a planted foot at ${hz} Hz clears the floor until reset, ignoring teleports`, (): void => {
    const root = new Group();
    const left = leg(root, 'l', 0.006);
    const right = leg(root, 'r', 0.006);
    const dt: number = 1 / hz;
    const boots = bootContact(root, 1);
    assert.ok(boots);
    const planted = right.heel();
    boots.apply(0, false, dt);
    boots.restore();
    left.hip.position.z += 6 * dt;
    const flat = left.heel();
    boots.apply(0, false, dt);
    const high = left.heel();
    assert.ok(high.y > 0.05);
    close(right.heel(), planted);
    boots.restore();
    boots.apply(0, false, 0);
    close(left.heel(), high);
    boots.restore();
    boots.reset();
    boots.apply(0, false, dt);
    close(left.heel(), flat);
    boots.restore();
    left.hip.position.z += 3;
    boots.apply(0, false, dt);
    close(left.heel(), flat.clone().add(new Vector3(0, 0, 3)));
  });
}

void test('a partial rig or toes with other axes stay on their authored animation', (): void => {
  const root = new Group();
  leg(root, 'l', 0);
  assert.equal(bootContact(root, 1), null);
  const right = leg(root, 'r', 0);
  assert.equal(bootContact(root, 0), null);
  const toe = right.ankle.getObjectByName('ball_r');
  assert.ok(toe);
  toe.position.set(0, 0, 0.1);
  assert.equal(bootContact(root, 1), null);
});
