import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, WebGLRenderTarget } from 'three';
import { reuseFrame, TemporalPass } from './temporal.ts';

void test('temporal jitter restores the picking projection and rejects stale history', (): void => {
  const camera = new PerspectiveCamera();
  const before = camera.projectionMatrix.clone();
  const inverse = camera.projectionMatrixInverse.clone();
  const target = new WebGLRenderTarget();
  const pass = new TemporalPass(target);
  pass.setSize(1280, 720);
  pass.begin(camera, 100);
  assert.ok(!camera.projectionMatrix.equals(before));
  pass.restore(camera);
  assert.ok(camera.projectionMatrix.equals(before));
  assert.ok(camera.projectionMatrixInverse.equals(inverse));
  assert.equal(reuseFrame(16, 1), true);
  assert.equal(reuseFrame(16, 6), false);
  assert.equal(reuseFrame(300, 0), false);
  pass.dispose();
  target.dispose();
});
