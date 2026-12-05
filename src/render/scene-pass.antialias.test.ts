import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { Vector2 } from 'three';
import { singleSampleAntialias } from './scene-pass.ts';

void test('the edge pass samples one actual render texel after resize and render scaling', (): void => {
  const pass = singleSampleAntialias();
  const resolution: IUniform<unknown> | undefined = pass.uniforms['resolution'];
  assert.ok(resolution);
  pass.setSize(1536, 864);
  assert.deepEqual(resolution.value, new Vector2(1 / 1536, 1 / 864));
  pass.setSize(1152, 648);
  assert.deepEqual(resolution.value, new Vector2(1 / 1152, 1 / 648));
  pass.setSize(0, 0);
  assert.deepEqual(resolution.value, new Vector2(1, 1));
  pass.dispose();
});
