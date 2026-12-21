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
