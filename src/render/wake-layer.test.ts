import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Quaternion } from 'three';
import { createWakeLayer, type WakeLayer } from './wake-layer.ts';

void test('the waking turn is laid over the clip and taken off again before the next one', () => {
  const root: Object3D = new Object3D();
  const neck: Object3D = new Object3D();
  const head: Object3D = new Object3D();
  root.add(neck);
  neck.add(head);
  head.rotation.x = 0.2;
  const before: Quaternion = head.quaternion.clone();
  let restored: number = 0;
  const layer: WakeLayer = createWakeLayer(root, { head, neck, chest: [] }, { restore: (): void => { restored += 1; } });
  layer.undo();
  assert.equal(restored, 0);
  layer.apply({ share: 1, turn: 1, dip: 0, breath: 0, standing: false });
  assert.ok(head.quaternion.angleTo(before) > 0.01);
  assert.ok(neck.quaternion.angleTo(new Quaternion()) > 0.01);
  layer.undo();
  layer.undo();
  assert.equal(restored, 1);
  assert.ok(head.quaternion.angleTo(before) < 1e-6);
});
