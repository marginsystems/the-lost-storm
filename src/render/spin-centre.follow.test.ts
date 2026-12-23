import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D } from 'three';
import type { SpinCentre } from './spin-centre.ts';
import { createSpinCentre, followPivot } from './spin-centre.ts';

void test('the pivot is the joint seen from the body, whichever way the body faces and wherever it stands', (): void => {
  for (const yaw of [0, 1.3, -2.4]) {
    const root: Object3D = new Object3D();
    const joint: Object3D = new Object3D();
    root.position.set(5, 0.2, -3);
    root.rotation.y = yaw;
    joint.position.set(0.3, 1, 0.1);
    root.add(joint);
    const centre: SpinCentre = createSpinCentre();
    followPivot(centre, root, joint);
    assert.ok(Math.abs(centre.pivot.x - 0.3) < 1e-6);
    assert.ok(Math.abs(centre.pivot.z - 0.1) < 1e-6);
  }
});
