import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { strideContact } from './stride-contact.ts';

for (const [ankle, toe] of [['foot_l', 'ball_l'], ['DEF-footR', 'DEF-toeR']] as const) {
  void test(`plant ${toe} in world space and restore the sampled joint before the next pose`, (): void => {
    const root: Group = new Group();
    const foot: Group = new Group();
    const tip: Group = new Group();
    root.add(foot);
    foot.add(tip);
    foot.name = ankle;
    tip.name = toe;
    root.rotation.y = Math.PI / 2;
    const contact = strideContact(root);
    contact.apply(0, 1 / 60, 1, 0);
    root.position.x += 0.04;
    contact.restore();
    contact.apply(0, 1 / 60, 1, 0);
    assert.ok(tip.getWorldPosition(new Vector3()).length() < 1e-6);
    contact.restore();
    assert.equal(foot.position.length(), 0);
    contact.apply(0, 1 / 60, 0, 0);
    assert.equal(tip.getWorldPosition(new Vector3()).x, 0.04);
  });
}

void test('a larger humanoid plants at its scaled sole height without pulling its pelvis down', (): void => {
  const root: Group = new Group();
  root.scale.setScalar(2);
  const pelvis: Group = new Group();
  pelvis.name = 'pelvis';
  pelvis.position.y = 0.96;
  const foot: Group = new Group();
  foot.name = 'foot_l';
  foot.position.y = 0.055;
  const toe: Group = new Group();
  toe.name = 'ball_l';
  foot.add(toe);
  root.add(pelvis, foot);
  const contact = strideContact(root, 2);
  contact.apply(0, 1 / 60, 1, 1);
  assert.equal(pelvis.position.y, 0.96);
  contact.restore();
  root.position.x += 0.12;
  contact.apply(0, 1 / 60, 1, 1);
  assert.ok(Math.abs(toe.getWorldPosition(new Vector3()).x) < 1e-6);
  contact.restore();
  assert.equal(foot.position.x, 0);
});

function plantedLeg(): { root: Group; heel: () => Vector3; toe: Group } {
  const root = new Group();
  const thigh = new Group();
  const knee = new Group();
  const foot = new Group();
  const toe = new Group();
  thigh.name = 'thigh_l';
  knee.name = 'calf_l';
  foot.name = 'foot_l';
  toe.name = 'ball_l';
  root.add(thigh);
  thigh.add(knee);
  knee.add(foot);
  foot.add(toe);
  thigh.position.y = 0.96;
  knee.position.set(0, -0.45, 0.17);
  foot.position.set(0, -0.45, -0.17);
  foot.rotation.x = Math.PI / 2;
  toe.position.y = 0.159;
  const heel = (): Vector3 => foot.localToWorld(new Vector3(0, 0.012, 0.095));
  return { root, heel, toe };
}

void test('a boot returning from a roll supports the pivot from its last contact', (): void => {
  const { root, heel } = plantedLeg();
  const contact = strideContact(root, 1, true);
  const shape = {
    left: new Vector3(), right: new Vector3(), leftMark: new Vector3(), rightMark: new Vector3(),
    compact: 0, plant: 1, brace: 1, stepOver: 0,
  };
  for (let frame: number = 0; frame <= 8; frame++) {
    contact.restore();
    root.position.x = frame * 0.022;
    shape.brace = shape.plant = 1 - frame / 10;
    contact.apply(0, 1 / 60, 0, 0, shape);
  }
  const landed: Vector3 = heel();
  assert.ok(landed.x > 0.09);
  contact.restore();
  contact.apply(0, 1 / 60, 0, 0, shape, undefined, true);
  assert.ok(heel().distanceTo(landed) < 0.005);
});

void test('the pivot out of a roll eases only the lifted boot and releases before its next plant', (): void => {
  for (const hz of [30, 60, 120]) {
    const { root, heel } = plantedLeg();
    const contact = strideContact(root, 1, true);
    const shape = {
      left: new Vector3(), right: new Vector3(), leftMark: new Vector3(), rightMark: new Vector3(),
      compact: 0, plant: 1, brace: 1, stepOver: 0,
    };
    const dt = 1 / hz;
    contact.apply(0, dt, 0, 0, shape);
    const planted = heel();
    contact.restore();
    root.position.x = 0.34;
    shape.stepOver = -0.14;
    contact.apply(0, dt, 0, 0, shape);
    assert.ok(heel().distanceTo(planted) < 1e-6);
    shape.stepOver = 0.14;
    let previous = 0;
    for (let i = 1; i <= hz / 6; i++) {
      contact.restore();
      contact.apply(0, dt, 0, 0, shape);
      const boot = heel();
      assert.ok(boot.y > 0.08 && boot.x > previous);
      assert.ok((boot.x - previous) / dt < 6);
      previous = boot.x;
    }
    assert.ok(previous > 0.32);
    contact.restore();
    shape.stepOver = 0;
    contact.apply(0, dt, 0, 0, shape);
    const landed = heel();
    contact.restore();
    root.position.x += 0.06;
    contact.apply(0, dt, 0, 0, shape);
    assert.ok(heel().distanceTo(landed) < 1e-6);
  }
});

void test('a braced sword stance supports the heel even when the toe marker is clear of the floor', (): void => {
  const { root, heel, toe } = plantedLeg();
  const contact = strideContact(root, 1, true);
  const stance = { weight: 0.1, left: new Vector3(), right: new Vector3() };
  const source = heel();
  assert.ok(toe.getWorldPosition(new Vector3()).y > 0.055 && source.y < 0);
  contact.apply(0, 1 / 60, 0.4, 0, undefined, stance);
  const planted = heel();
  assert.ok(planted.y > 0 && planted.y < 0.01);
  contact.restore();
  assert.ok(heel().distanceTo(source) < 1e-6);
  root.position.x = 0.31;
  contact.apply(0, 1 / 60, 0.55, 0, undefined, stance);
  assert.ok(heel().distanceTo(planted) < 1e-6);
  contact.restore();
  stance.weight = 0;
  for (let frame: number = 1; frame <= 9; frame++) {
    root.position.x += 0.008;
    contact.apply(0, 1 / 60, 1 - frame / 10, 0, undefined, stance);
    assert.ok(heel().distanceTo(planted) < 1e-6);
    contact.restore();
  }
  stance.weight = 0.01;
  contact.apply(0, 1 / 60, 0.1, 0, undefined, stance);
  assert.ok(heel().distanceTo(planted) < 1e-6);
  contact.restore();
  contact.apply(0, 1 / 60, 0, 0);
  assert.ok(heel().distanceTo(source.add(root.position)) < 1e-6);
  contact.apply(0, 1 / 60, 0, 0, undefined, undefined, true);
  const resting = heel();
  assert.ok(resting.y > 0 && Math.abs(resting.x - source.x) < 1e-6);
  contact.restore();
  assert.ok(heel().distanceTo(source) < 1e-6);
});
