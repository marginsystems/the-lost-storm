import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Mesh, MeshStandardMaterial, ShaderLib } from 'three';
import { createGhostUniforms, createRigGlow, GHOST, makeGhost } from './ghost-material.ts';
import { createHotSteel } from './wheelsteel.ts';

void test('a companion’s Millwheel heats without tinting other ghosts or bypassing their dissolve', (): void => {
  const blade: MeshStandardMaterial = new MeshStandardMaterial({ name: 'Wheelsteel' });
  const body: MeshStandardMaterial = new MeshStandardMaterial();
  const ghost = createGhostUniforms(new Color(), 0.5);
  for (const material of [blade, body]) makeGhost(material, createRigGlow(), ghost);
  assert.equal(body.customProgramCacheKey(), GHOST.programKey);
  assert.notEqual(body.customProgramCacheKey(), blade.customProgramCacheKey());
  const uniforms: Record<string, unknown> = {};
  const shader = { ...ShaderLib.standard, uniforms };
  const compile: unknown = Reflect.get(blade, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, blade, [shader]);
  assert.equal(uniforms['uGhostDissolve'], ghost.dissolve);
  assert.ok(shader.fragmentShader.includes('firelight * hot'));
  const steel = createHotSteel();
  steel.take(new Mesh(undefined, blade));
  steel.step(0, 1);
  assert.notDeepEqual(uniforms['uTemper'], { value: 0 });
  steel.clear();
  assert.deepEqual(uniforms['uTemper'], { value: 0 });
});
