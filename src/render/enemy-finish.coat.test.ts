import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { COAT_DECLARE, COAT_SHADE, COAT_VERTEX } from './beast-coat.ts';
import { WOUND_DECLARE, WOUND_SHADE } from './body-wounds.ts';
import { patchEnemyShader } from './enemy-finish.ts';
import type { EnemyShader } from './enemy-finish.ts';

function patched(coated: boolean): EnemyShader {
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchEnemyShader(shader, {}, coated);
  return shader;
}

void test('a coat is laid over the skin and under the wounds', (): void => {
  const { fragmentShader, vertexShader }: EnemyShader = patched(true);
  const coat: number = fragmentShader.indexOf(COAT_SHADE);
  assert.ok(coat > fragmentShader.indexOf('metalnessFactor = max(metalnessFactor,uHide.x)'));
  assert.ok(coat < fragmentShader.indexOf(WOUND_SHADE));
  assert.ok(fragmentShader.indexOf(COAT_DECLARE) > fragmentShader.indexOf(WOUND_DECLARE));
  assert.ok(vertexShader.includes(COAT_VERTEX));
});

void test('a body without a coat keeps the shader it had', (): void => {
  const { fragmentShader, vertexShader }: EnemyShader = patched(false);
  assert.ok(!fragmentShader.includes('uCoat') && !vertexShader.includes('vCoatUp'));
  assert.ok(vertexShader.includes('vDread = position;'));
});
