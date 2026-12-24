import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { BodyGloss } from '../../sim/content/coat-types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { GLOSS_DECLARE, GLOSS_SHADE, glossUniforms } from './body-gloss.ts';
import { WOUND_DECLARE } from './body-wounds.ts';
import { patchEnemyShader } from './enemy-finish.ts';
import type { EnemyShader } from './enemy-finish.ts';
import { CROWN_SHADE } from './split-crown.ts';

const GLOSS: BodyGloss = { cloth: 0.9, skin: 0.6, raw: 0.4, gilt: 0.7 };

void test('a body with no gloss of its own keeps the one it was drawn with', (): void => {
  assert.equal(glossUniforms(undefined).uGloss.value.x, 0);
  assert.deepEqual(glossUniforms(GLOSS).uGloss.value.toArray(), [0.9, 0.6, 0.4, 0.7]);
  assert.ok(GLOSS_SHADE.includes('if (uGloss.x > 0.0)'));
});

void test('the paint is sorted after its colour is read and before the skull splits', (): void => {
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchEnemyShader(shader, {});
  const at: number = shader.fragmentShader.indexOf(GLOSS_SHADE);
  assert.ok(at > shader.fragmentShader.indexOf('vec3 innerSkin = '));
  assert.ok(at > shader.fragmentShader.indexOf(WOUND_DECLARE));
  assert.ok(at < shader.fragmentShader.indexOf(CROWN_SHADE));
  assert.ok(shader.fragmentShader.includes(GLOSS_DECLARE));
});

void test('the gloss shader is balanced and holds only floats', (): void => {
  assert.deepEqual(unsafeGlsl(GLOSS_SHADE), []);
  assert.equal(GLOSS_SHADE.split('(').length, GLOSS_SHADE.split(')').length);
  assert.equal(GLOSS_SHADE.split('{').length, GLOSS_SHADE.split('}').length);
  assert.doesNotMatch(GLOSS_SHADE, /(?<![\w.])\d+(?![\w.])/);
});
