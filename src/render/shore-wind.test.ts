import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { patchSway, swayed } from './shore-wind.ts';

void test('a tree bends in the wind from the root up, where three.js places its vertices', (): void => {
  const shader = { vertexShader: ShaderLib.standard.vertexShader };
  patchSway(shader);
  assert.ok(shader.vertexShader.includes('vec2 windLean(') && shader.vertexShader.includes('swayHigh * swayHigh * uSway.x'));
  assert.ok(shader.vertexShader.indexOf('#include <begin_vertex>') < shader.vertexShader.indexOf('float swayHigh'));
});

void test('a thing with no sway keeps its own material untouched', (): void => {
  const still: MeshStandardMaterial = new MeshStandardMaterial();
  const key: string = still.customProgramCacheKey();
  assert.equal(swayed(still, 0, 4), still);
  assert.equal(still.customProgramCacheKey(), key);
  assert.notEqual(swayed(new MeshStandardMaterial(), 0.2, 4).customProgramCacheKey(), key);
});
