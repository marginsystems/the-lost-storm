import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { IUniform } from 'three';
import { patchEnemyShader, type EnemyShader } from './enemy-finish.ts';
import { INNER_LIGHT } from './inner-light.ts';

const EMISSIVE: RegExp = /totalEmissiveRadiance \+= uBlood[^;]*;/g;

function patched(level: IUniform<number>): EnemyShader {
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchEnemyShader(shader, { uInnerLevel: level });
  return shader;
}

void test('the red edge of an enemy dies with its body, and an unaware enemy keeps all of it', (): void => {
  const glows: readonly string[] = patched({ value: INNER_LIGHT.steady }).fragmentShader.match(EMISSIVE) ?? [];
  assert.equal(glows.length, 1);
  for (const glow of glows) assert.ok(glow.includes(`smoothstep(0.0,${INNER_LIGHT.asleep.toFixed(3)},uInnerLevel)`), glow);
});

void test('the finish reads the level of the body it is on', (): void => {
  const level: IUniform<number> = { value: INNER_LIGHT.asleep };
  assert.equal(patched(level).uniforms['uInnerLevel'], level);
});
