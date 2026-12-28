import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { spinFollow } from './spin-follow.ts';

void test('the sword shoulder carries the last degrees through gait takeover without dragging a planted foot around', (): void => {
  for (const name of ['upperarm_r', 'DEF-upper_armR']) {
    const root = new Group();
    root.position.set(2, 0, -3);
    root.rotation.y = -0.4;
    const arm = new Bone();
    arm.name = name;
    arm.position.set(-0.2, 1.3, 0.05);
    root.add(arm);
    const holder = new Group();
    arm.add(holder);
    holder.position.z = 0.58;
    const tip = new Vector3(0, 0, 0.86);
    const follow = must(spinFollow({ holder, size: 1, hilt: new Vector3(), tip }), name);
    const point = (): Vector3 => holder.localToWorld(tip.clone());
    const angle = (): number => {
      const v: Vector3 = point().sub(root.position);
      return Math.atan2(v.x, v.z);
    };
    const rest: number = angle();
    follow.sustain(root, point(), root.position, rest + 0.08);
    assert.ok(Math.abs(angle() - rest - 0.08) < 1e-6);
    assert.equal(root.rotation.y, -0.4);
    follow.restore();
    assert.equal(angle(), rest);
    assert.ok(follow.ease(0));
    assert.ok(Math.abs(angle() - rest - 0.08) < 1e-6);
    follow.restore();
    assert.ok(follow.ease(0.07));
    assert.ok(angle() > rest && angle() < rest + 0.08);
    follow.restore();
    assert.equal(follow.ease(0.14), false);
    assert.equal(angle(), rest);
  }
});
