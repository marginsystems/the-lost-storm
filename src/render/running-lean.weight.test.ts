import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Vector3 } from 'three';
import { createRunningLean, type RunningLean } from './running-lean.ts';

for (const hz of [30, 60, 120]) {
  void test(`weight travels forward on launch and back on braking without accumulating at ${hz} Hz`, (): void => {
    const root: Group = new Group();
    const chest: Bone = new Bone();
    root.add(chest);
    const lean: RunningLean = createRunningLean(chest);
    const sample = (speed: number, count: number): number => {
      for (let frame: number = 0; frame < count; frame += 1) {
        lean.restore();
        lean.apply(true, speed, 0, 0, 1 / hz);
      }
      return new Vector3(0, 1, 0).applyQuaternion(chest.quaternion).z;
    };
    const launch: number = sample(6.4, hz / 15);
    const cruise: number = sample(6.4, hz);
    assert.ok(launch > 0.13 && launch < 0.19);
    assert.ok(cruise > 0.04 && cruise < 0.06);
    assert.ok(sample(0, hz / 15) < -0.09);
    assert.equal(sample(0, hz), 0);
    sample(6.4, hz / 15);
    lean.restore();
    lean.apply(false, 0, 0, 0, 1 / hz);
    assert.equal(sample(0, 1), 0);
  });
}

void test('a known stop transfers weight before arrival while the feet keep their travel speed', (): void => {
  const chest: Bone = new Bone();
  new Group().add(chest);
  const lean: RunningLean = createRunningLean(chest);
  for (let frame: number = 0; frame < 60; frame += 1) {
    lean.restore();
    lean.apply(true, 6.4, 0, 0, 1 / 60, (60 - frame) / 60);
  }
  assert.ok(chest.rotation.x < -0.04);
  lean.restore();
  lean.apply(true, 6.4, 0, 0, 1 / 30);
  assert.ok(chest.rotation.x > 0);
});
