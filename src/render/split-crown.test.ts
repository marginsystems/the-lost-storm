import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { WOUND_DECLARE, WOUND_SHADE } from './body-wounds.ts';
import { patchEnemyShader } from './enemy-finish.ts';
import type { EnemyShader } from './enemy-finish.ts';
import { CROWN_DECLARE, CROWN_SHADE, crownUniforms } from './split-crown.ts';

const PLAIN: InnerLight = { color: '#ff4a14', paint: [1, -1.6, -1.2], strength: 3, core: 1, coreGain: 1, from: 0.01, full: 0.05, low: 1.2, high: 1.9 };

void test('only a body whose light names a crown has its skull split', (): void => {
  assert.equal(crownUniforms(undefined).uCrown.value.w, 0);
  assert.equal(crownUniforms(PLAIN).uCrown.value.w, 0);
  const { uCrown, uCrownCells } = crownUniforms({ ...PLAIN, crown: { at: [0, 2, 0.1], reach: 0.2, cells: 17 } });
  assert.deepEqual(uCrown.value.toArray(), [0, 2, 0.1, 0.2]);
  assert.equal(uCrownCells.value, 17);
});

void test('the splits are drawn after the noise they are cut with, and under fresh wounds', (): void => {
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchEnemyShader(shader, {});
  assert.ok(shader.fragmentShader.indexOf(CROWN_DECLARE) > shader.fragmentShader.indexOf(WOUND_DECLARE));
  assert.ok(shader.fragmentShader.indexOf(CROWN_SHADE) > shader.fragmentShader.indexOf(CROWN_DECLARE));
  assert.ok(shader.fragmentShader.indexOf(CROWN_SHADE) < shader.fragmentShader.indexOf(WOUND_SHADE));
});

void test('the fire in the splits dies with the body', (): void => {
  const [glow] = CROWN_SHADE.match(/totalEmissiveRadiance \+=[^;]*;/) ?? [];
  assert.ok(glow !== undefined && glow.includes('uInnerLevel'));
});

void test('the crown shader is balanced and holds only floats', (): void => {
  const source: string = `${CROWN_DECLARE}\n${CROWN_SHADE}`;
  assert.deepEqual(unsafeGlsl(source), []);
  assert.equal(source.split('(').length, source.split(')').length);
  assert.equal(source.split('{').length, source.split('}').length);
  assert.doesNotMatch(source, /(?<![\w.])\d+(?![\w.])/);
});
