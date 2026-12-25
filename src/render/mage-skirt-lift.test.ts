import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { mageSkirtFlex, mageSkirtLeft, mageSkirtLift, mageSkirtPull } from './mage-skirt-lift.ts';

function bent(point: Vector3, side: 1 | -1, angle: number): Vector3 {
  const { x, y, z } = point;
  const hip: Vector3 = new Vector3(0.077 * side, 0.847, -0.01);
  const delta: Vector3 = mageSkirtLift(x, y, z, side, new Vector3());
  const rest: Vector3 = point.clone().addScaledVector(delta, mageSkirtFlex(angle));
  const thigh: Vector3 = rest.clone().sub(hip).applyAxisAngle(new Vector3(-1, 0, 0), angle).add(hip);
  return rest.lerp(thigh, mageSkirtPull(y) * mageSkirtLeft(x * side));
}

void test('the hem curves over either raised thigh while the yoke, rear and opposite leg stay in place', (): void => {
  for (const side of [1, -1] as const) {
    const hem: Vector3 = new Vector3(0.09 * side, 0.78, 0.114);
    const lifted: Vector3 = bent(hem, side, 1.75);
    assert.ok(lifted.y > 0.966 && lifted.y < 0.996);
    assert.ok(lifted.z > 0.19 && lifted.z < 0.23);
    assert.ok(lifted.z > bent(hem.clone().setY(0.83), side, 1.75).z);
    assert.deepEqual(bent(hem, side, 0), hem);
    const target: Vector3 = new Vector3(1, 1, 1);
    assert.equal(mageSkirtLift(hem.x, 1, hem.z, side, target).lengthSq(), 0);
    assert.equal(mageSkirtLift(hem.x, hem.y, -0.08, side, target).lengthSq(), 0);
    assert.equal(mageSkirtLift(-hem.x, hem.y, hem.z, side, target).lengthSq(), 0);
  }
});

void test('two raised knees share one central fold and back swings cannot drive the hem up', (): void => {
  const left: Vector3 = mageSkirtLift(0, 0.78, 0.13, 1, new Vector3());
  const right: Vector3 = mageSkirtLift(0, 0.78, 0.13, -1, new Vector3());
  assert.equal(left.x, -right.x);
  assert.equal(left.y, right.y);
  assert.equal(left.z, right.z);
  assert.equal(mageSkirtLeft(0), 0.5);
  assert.equal(mageSkirtFlex(-1.6), 0);
  assert.equal(mageSkirtFlex(0.1), 0);
  assert.ok(mageSkirtFlex(1.1) > 0 && mageSkirtFlex(1.1) < mageSkirtFlex(1.65));
  assert.equal(mageSkirtFlex(2), 1);
});
