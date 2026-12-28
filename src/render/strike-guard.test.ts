import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, Group } from 'three';
import { must } from '../../test/support.ts';
import { createStrikeGuard } from './strike-guard.ts';

void test('heavy telegraphs keep the chest and gaze on target across a full turn, then release to the authored contact', (): void => {
  for (const yaw of [0, 2.4, -1.5]) {
    const root = new Group();
    root.rotation.y = yaw;
    const hips = new Bone();
    const head = new Bone();
    root.add(hips);
    hips.add(head);
    for (const side of ['l', 'r']) {
      const thigh = new Bone();
      thigh.name = 'thigh_' + side;
      thigh.position.x = side === 'l' ? 0.16 : -0.16;
      hips.add(thigh);
    }
    const guard = must(createStrikeGuard(hips, head), 'guard');
    for (const clip of ['Sword_Slam_Charged', 'Sword_Sweep']) {
      hips.rotation.y = -0.35;
      guard.start(clip, true, 1.3);
      for (const radians of [-2.8, -3.14, 3.14, 2.8]) {
        hips.rotation.y = radians;
        const raw = hips.quaternion.clone();
        head.rotation.y = 0.28;
        guard.turn(0.41, yaw);
        guard.look(yaw);
        assert.ok(Math.abs(hips.rotation.y) < 0.3);
        assert.ok(Math.abs(hips.rotation.y + head.rotation.y) < 0.1);
        guard.restore();
        assert.ok(hips.quaternion.equals(raw));
        guard.turn(1, yaw);
        assert.ok(hips.quaternion.equals(raw));
      }
    }
  }
});
