import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Object3D } from 'three';
import { bodyJoints, type BodyJoints } from './body-joints.ts';

void test('a body with no named bones has no joints to move', () => {
  const joints: BodyJoints = bodyJoints(new Object3D(), {});
  assert.equal(joints.head, undefined);
  assert.equal(joints.neck, undefined);
  assert.deepEqual(joints.chest, []);
  assert.equal(joints.hips, null);
});
