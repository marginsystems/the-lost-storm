import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Vector3, type Object3D } from 'three';
import { must } from '../../test/support.ts';
import { createSpinStep, spinFootfall } from './spin-step.ts';
import { shownTurn, spinCycle, spinStyleFrom } from './spin-style.ts';

const LAP: number = 2 * Math.PI;

void test('both rigs push from a fixed outside toe, then lift it and catch the blade with a wide stance', (): void => {
  const up = new Vector3(0, 1, 0);
  const point = new Vector3();
  for (const mage of [false, true]) {
    const radius: number = mage ? 0.42 : 0.49;
    for (let i: number = -7; i <= 7; i++) {
      const phase: number = i / 10;
      assert.equal(spinFootfall(point, phase, false, mage, 0), 1);
      point.applyAxisAngle(up, phase);
      assert.ok(point.distanceTo(new Vector3(-radius, 0, 0)) < 1e-6);
    }
    spinFootfall(point, Math.PI, false, mage, 0);
    assert.ok(point.y >= 0.12);
    spinFootfall(point, Math.PI, false, mage, 1);
    const first: Vector3 = point.clone();
    spinFootfall(point, Math.PI, true, mage, 1);
    assert.ok(point.distanceTo(first) > 0.6);
    assert.equal(first.y + point.y, 0);
  }
});

void test('the display cycle follows one complete body performance per turn with no seam at the wrap', (): void => {
  const style = spinStyleFrom('');
  const toe = new Vector3();
  const last = new Vector3();
  let previous: number = 0;
  for (let i: number = 1; i <= 200; i++) {
    const phase: number = shownTurn(style, i * LAP / 100);
    assert.ok(phase > previous);
    if (i % 100 === 0) assert.ok(Math.abs(phase - i * LAP / 100) < 1e-8);
    const cycle: number = must(spinCycle(style, phase), 'loop phase');
    assert.ok(Math.abs(Math.sin(LAP * cycle) - Math.sin(phase)) < 1e-8);
    spinFootfall(toe, phase, false, false, 0);
    if (i > 1) assert.ok(toe.distanceTo(last) < 0.08);
    last.copy(toe);
    previous = phase;
  }
});

function joint(parent: Object3D, name: string, y: number, z: number): Bone {
  const bone = new Bone();
  bone.name = name;
  bone.position.set(0, y, z);
  parent.add(bone);
  return bone;
}

void test('the support foot stays in place through a turn, repeated samples and the next contact', (): void => {
  for (const hz of [30, 60, 120, 144]) {
    const root = new Group();
    const thigh = joint(root, 'thigh_l', 0.86, 0);
    const knee = joint(thigh, 'calf_l', -0.39, 0.29);
    const ankle = joint(knee, 'foot_l', -0.37, -0.29);
    const toe = joint(ankle, 'ball_l', -0.06, 0.105);
    const step = must(createSpinStep(root, true, false, 1), 'left foot');
    let planted: Vector3 | undefined;
    for (let i: number = 0; i <= hz * 0.1; i++) {
      root.rotation.y = 2.3 + i / hz * 12;
      root.position.z = i / hz;
      for (const dt of [1 / hz, 0]) {
        step.apply(root.rotation.y, dt, 0, 1, 0);
        const now = toe.getWorldPosition(new Vector3());
        planted ??= now;
        assert.ok(now.distanceTo(planted) < 1e-6);
        step.restore();
        assert.equal(knee.quaternion.w, 1);
      }
    }
  }
});

function stepPath(yaw: number): Vector3[] {
  const parent = new Group();
  parent.rotation.y = yaw;
  parent.position.set(4, 0.8, -3);
  const root = new Group();
  parent.add(root);
  const thigh = joint(root, 'thigh_l', 0.86, 0);
  const knee = joint(thigh, 'calf_l', -0.39, 0.29);
  const ankle = joint(knee, 'foot_l', -0.37, -0.29);
  const toe = joint(ankle, 'ball_l', -0.06, 0.105);
  const step = must(createSpinStep(root, true, false, 1), 'left foot');
  const points: Vector3[] = [];
  for (let i: number = 0; i < 12; i++) {
    root.rotation.y = 0.5 + i / 6;
    root.position.z = i / 60;
    step.apply(root.rotation.y, 1 / 60, 0, 1, 0);
    for (const part of [knee, toe]) points.push(parent.worldToLocal(part.getWorldPosition(new Vector3())));
    step.restore();
  }
  return points;
}

void test('a moving spin keeps the same planted toe and knee bend under a rotated scene parent', (): void => {
  const original: Vector3[] = stepPath(0);
  for (const [i, point] of stepPath(1.3).entries()) assert.ok(point.distanceTo(must(original[i], 'position')) < 1e-6);
});

void test('partial weight clears the lower end of the foot when the heel or toe starts below the floor', (): void => {
  for (const tilt of [-0.05, 0.05]) {
    const root = new Group();
    const thigh = joint(root, 'thigh_l', 0.735, 0);
    const knee = joint(thigh, 'calf_l', -0.39, 0.29);
    const ankle = joint(knee, 'foot_l', -0.37, -0.29);
    const toe = joint(ankle, 'ball_l', tilt, 0.105);
    const step = must(createSpinStep(root, true, false, 1), 'left foot');
    for (const weight of [0.06, 0.25, 0.6, 1]) {
      step.apply(Math.PI, 1 / 60, 0, weight, 0);
      for (const part of [ankle, toe]) assert.ok(part.getWorldPosition(new Vector3()).y >= 0.013 - 1e-6, part.name + ' at ' + weight);
      step.restore();
    }
  }
});
