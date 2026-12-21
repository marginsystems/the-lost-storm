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
