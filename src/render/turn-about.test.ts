import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Object3D, Vector3 } from 'three';
import type { RigDef } from '../../sim/content/types.ts';
import { pivotOf, turnAbout } from './turn-about.ts';

const MIDDLE: number = 0.6;

function body(): Object3D {
  const root: Object3D = new Object3D();
  root.rotation.order = 'YXZ';
  root.rotation.y = 0.8;
  root.position.set(3, 0.4, -2);
  return root;
}

function at(root: Object3D, height: number): Vector3 {
  root.updateMatrixWorld(true);
  return new Vector3(0, height, 0).applyMatrix4(root.matrixWorld);
}

void test('a flying body tips about its own middle, which stays where it was', (): void => {
  const root: Object3D = body();
  const middle: Vector3 = at(root, MIDDLE);
  turnAbout(root, MIDDLE, 0.4, -0.3);
  assert.ok(at(root, MIDDLE).distanceTo(middle) < 1e-9);
  assert.deepEqual([root.rotation.x, root.rotation.y, root.rotation.z], [0.4, 0.8, -0.3]);
  assert.ok(at(root, MIDDLE * 2).distanceTo(middle) > MIDDLE * 0.9);
});

void test('the middle stays where it was at any size of body', (): void => {
  const bat: Pick<RigDef, 'lift' | 'height' | 'scale'> = { lift: 0.6, height: 4.5, scale: 0.3 };
  for (const size of [0.5, 1.35, 3]) {
    const root: Object3D = body();
    root.scale.setScalar(size);
    const middle: Vector3 = at(root, (bat.height * bat.scale) / 2);
    turnAbout(root, pivotOf(bat, size), 0.4, -0.3);
    assert.ok(at(root, (bat.height * bat.scale) / 2).distanceTo(middle) < 1e-9, String(size));
  }
});

void test('a body on the ground tips about its feet', (): void => {
  const root: Object3D = body();
  turnAbout(root, pivotOf({ lift: 0, height: 2, scale: 0.5 }, 1), 0.4, 0);
  assert.deepEqual(root.position.toArray(), [3, 0.4, -2]);
  assert.equal(pivotOf({ lift: 0.6, height: 4, scale: 0.5 }, 1.5), 1.5);
});
