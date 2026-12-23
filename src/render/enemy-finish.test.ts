import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { IUniform } from 'three';
import { patchEnemyShader, type EnemyShader } from './enemy-finish.ts';
import { WOUND_DECLARE, WOUND_SHADE } from './body-wounds.ts';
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

void test('the wounds are laid over the finished skin, before the light falls on it', (): void => {
  const { fragmentShader }: EnemyShader = patched({ value: INNER_LIGHT.steady });
  const at: number = fragmentShader.indexOf(WOUND_SHADE);
  assert.ok(at > fragmentShader.indexOf(WOUND_DECLARE) && fragmentShader.includes(WOUND_DECLARE));
  assert.ok(at > fragmentShader.indexOf('metalnessFactor = max(metalnessFactor,uHide.x)'));
  assert.ok(at < fragmentShader.indexOf('#include <lights_physical_fragment>'));
});

void test('a cloth twisted inside out faces the eye before its edge is lit, so it never glows white', (): void => {
  const { fragmentShader }: EnemyShader = patched({ value: INNER_LIGHT.steady });
  const turned: number = fragmentShader.indexOf('normal = -normal');
  assert.ok(turned > fragmentShader.indexOf('#include <normal_fragment_maps>'));
  assert.ok(turned < fragmentShader.indexOf('float edge = 1.0'));
  assert.ok(turned < fragmentShader.indexOf('#include <emissivemap_fragment>'));
});
