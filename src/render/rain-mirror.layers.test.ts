import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, PerspectiveCamera } from 'three';
import { createRainMirror, RAIN_MIRROR, skipRainMirror } from './rain-mirror.ts';

void test('rain mirror disables the unreflected layer while keeping layer 0 and skipRainMirror marks full subtrees', (): void => {
  const eye: PerspectiveCamera = new PerspectiveCamera(40, 1.6, 1, 200);
  eye.layers.enable(RAIN_MIRROR.unreflectedLayer);
  eye.position.set(10, 14, 10);
  eye.lookAt(0, 0, 0);
  eye.updateMatrixWorld();

  const mirror = createRainMirror(4);
  assert.equal(mirror.aim(eye, 0), true);
  assert.equal(eye.layers.isEnabled(0), true);
  assert.equal(eye.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  assert.equal(mirror.camera.layers.isEnabled(0), true);
  assert.equal(mirror.camera.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), false);

  const root: Group = new Group();
  const child: Mesh = new Mesh();
  root.add(child);
  skipRainMirror(root);
  assert.equal(root.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  assert.equal(root.layers.isEnabled(0), false);
  assert.equal(child.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  assert.equal(child.layers.isEnabled(0), false);
  assert.equal(child.layers.test(eye.layers), true);
  assert.equal(child.layers.test(mirror.camera.layers), false);
  mirror.dispose();
});
