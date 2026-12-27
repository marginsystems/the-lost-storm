import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { createContactShadowPool } from './contact-shadow.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';

const UP: Vector3 = new Vector3(0, 1, 0);

function readMatrix(array: ArrayLike<number>, index: number): Matrix4 {
  const out: Matrix4 = new Matrix4();
  const offset: number = index * 16;
  const values: number[] = [];
  for (let i: number = 0; i < 16; i += 1) values.push(array[offset + i] ?? 0);
  out.fromArray(values);
  return out;
}

void test('contact shadow pool renders on the unreflected layer, matches compose matrices, grows, and compacts on hide', (): void => {
  const parent: Group = new Group();
  const pool = createContactShadowPool(parent, 2);
  assert.equal(pool.mesh.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  assert.equal(pool.mesh.layers.isEnabled(0), false);
  assert.equal(pool.mesh.frustumCulled, false);
  assert.equal(pool.mesh.visible, false);
  assert.equal(pool.active, 0);

  const a = pool.take();
  const b = pool.take();
  const c = pool.take();
  a.place(1, 0.025, 2, 1.5, 1.5, 1.5, 0);
  b.place(4, 0.05, -3, 0.86, 1, 1.75, 0.9);
  c.place(-2, 0.1, 5, 2, 2, 2, -0.4);
  assert.equal(pool.active, 3);
  assert.equal(pool.mesh.count, 3);
  assert.equal(pool.mesh.visible, true);

  const expectedB: Matrix4 = new Matrix4().compose(new Vector3(4, 0.05, -3), new Quaternion().setFromAxisAngle(UP, 0.9), new Vector3(0.86, 1, 1.75));
  const actualB: Matrix4 = readMatrix(pool.mesh.instanceMatrix.array, 1);
  for (let i: number = 0; i < 16; i += 1) assert.ok(Math.abs((actualB.elements[i] ?? 0) - (expectedB.elements[i] ?? 0)) < 1e-6);

  const versionBefore: number = pool.mesh.instanceMatrix.version;
  b.place(4, 0.05, -3, 0.86, 1, 1.75, 0.9);
  assert.equal(pool.mesh.instanceMatrix.version, versionBefore);

  a.hide();
  assert.equal(pool.active, 2);
  assert.equal(pool.mesh.count, 2);
  const expectedC: Matrix4 = new Matrix4().compose(new Vector3(-2, 0.1, 5), new Quaternion().setFromAxisAngle(UP, -0.4), new Vector3(2, 2, 2));
  const movedC: Matrix4 = readMatrix(pool.mesh.instanceMatrix.array, 0);
  for (let i: number = 0; i < 16; i += 1) assert.ok(Math.abs((movedC.elements[i] ?? 0) - (expectedC.elements[i] ?? 0)) < 1e-6);

  b.release();
  c.release();
  assert.equal(pool.active, 0);
  assert.equal(pool.mesh.visible, false);
  pool.dispose();
  assert.equal(parent.children.length, 0);
});
