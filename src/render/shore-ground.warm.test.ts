import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, DataTexture, Mesh } from 'three';
import { ShoreGroundMaterial } from './shore-ground.ts';
import { texturesOf } from './warm-up.ts';

void test('the loading screen finds the textures the shore ground reads only in its shader, so none uploads in the middle of a walk', (): void => {
  const sand: DataTexture = new DataTexture(new Uint8Array([90, 95, 105, 255]), 1, 1);
  const stone: DataTexture = new DataTexture(new Uint8Array([60, 65, 75, 255]), 1, 1);
  const ground: Mesh = new Mesh(new BoxGeometry(1, 1, 1), new ShoreGroundMaterial({ uSandColor: { value: sand }, uShelfColor: { value: stone }, uShoreTime: { value: 0 } }));
  assert.deepEqual(texturesOf(ground), [sand, stone]);
});
