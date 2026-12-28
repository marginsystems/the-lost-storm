import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { strideContact } from './stride-contact.ts';

function plantedLeg(): { root: Group; heel: () => Vector3; toe: Group } {
  const root = new Group();
  const thigh = new Group();
  const knee = new Group();
  const foot = new Group();
  const toe = new Group();
  thigh.name = 'thigh_r';
  knee.name = 'calf_r';
  foot.name = 'foot_r';
  toe.name = 'ball_r';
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

for (const hz of [30, 60, 120]) {
  void test(`the loaded right heel rolls out of a reverse cut over multiple frames at ${hz} Hz`, (): void => {
    const { root, heel } = plantedLeg();
    const contact = strideContact(root, 1, true);
    const stance = { left: new Vector3(), right: new Vector3(), weight: 0.75, recoveringReverse: false };
    const dt: number = 1 / hz;
    contact.apply(0, dt, 1, 0, undefined, stance);
    const planted = heel();
    contact.restore();
    root.position.x = 0.27;
    const raw = heel();
    stance.recoveringReverse = true;
    contact.apply(0, dt, 1, 0, undefined, stance);
    assert.ok(heel().distanceTo(planted) < 1e-6);
    contact.restore();
    stance.weight = 0;
    let last: number = planted.x;
    for (let i: number = 0; i < hz / 6; i++) {
      contact.apply(0, dt, 1, 0, undefined, stance);
      const x: number = heel().x;
      assert.ok(x > last && x - last < 2 * dt);
      last = x;
      contact.restore();
      assert.ok(heel().distanceTo(raw) < 1e-6);
    }
    assert.ok(last - planted.x > 0.17 && last < raw.x);
    contact.apply(0, dt, 0, 0);
    assert.ok(heel().distanceTo(raw) < 1e-6);
  });
}
