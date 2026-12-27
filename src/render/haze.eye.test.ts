import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DepthTexture, PerspectiveCamera } from 'three';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createHaze, hazeFragment } from './haze.ts';

void test('haze uploads camera world position to hazeEye instead of per-pixel near-plane unprojection', (): void => {
  const haze = createHaze();
  const camera: PerspectiveCamera = new PerspectiveCamera(30, 1.6, 1, 220);
  camera.position.set(12, 19, -8);
  camera.lookAt(0, 0, 0);
  haze.frame(camera, new DepthTexture(1, 1), 1.5);
  assert.equal(haze.uniforms.hazeEye.value.x, 12);
  assert.equal(haze.uniforms.hazeEye.value.y, 19);
  assert.equal(haze.uniforms.hazeEye.value.z, -8);
  const fragment: string = hazeFragment(OutputShader.fragmentShader);
  assert.ok(fragment.includes('uniform vec3 hazeEye;'));
  assert.ok(fragment.includes('vec3 eye = hazeEye;'));
  assert.equal(fragment.includes('vec4 eye = hazeUnproject'), false);
  assert.deepEqual(unsafeGlsl(fragment), []);
});
