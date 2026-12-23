import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, MeshStandardMaterial, ShaderLib } from 'three';
import { createGhostUniforms, createRigGlow, GHOST, makeGhost } from './ghost-material.ts';
import { STORM_DECLARE, STORM_SHADE } from './ghost-storm.ts';

interface Made {
  readonly uniforms: Record<string, unknown>;
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

function eyeOf(name: string): unknown {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name });
  makeGhost(material, createRigGlow(), createGhostUniforms(new Color(1, 1, 1), 1));
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  const made: Made = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  Reflect.apply(compile, material, [made]);
  return made.uniforms['uGhostEye'];
}

void test('only the eyes of an echo burn, and skin, hair and clothes do not', (): void => {
  assert.deepEqual(eyeOf(GHOST.eyes), { value: 1 });
  for (const name of ['skin', 'brows', 'MI_Hair_1', '']) assert.deepEqual(eyeOf(name), { value: 0 });
});

void test('the eyes light up as the echo turns hostile and go out as it dies', (): void => {
  assert.ok(STORM_DECLARE.includes('uniform float uGhostEye;'));
  assert.ok(STORM_SHADE.includes('uGhostEye * uGhostStorm.x * uGhostStorm.z'));
});
