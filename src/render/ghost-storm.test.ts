import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, MeshStandardMaterial, ShaderLib } from 'three';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms, createRigGlow, GHOST_SHADE, makeGhost } from './ghost-material.ts';
import type { GhostStorm, StormBody } from './ghost-storm.ts';
import { calmStorm, GHOST_STORM, STORM_BURN, STORM_DECLARE, STORM_SHADE, stirStorm, stormRise } from './ghost-storm.ts';

const DT: number = 1 / 60;
const BODY: StormBody = { x: 3, y: 0.5, z: -2, height: 1.9, alive: true };

void test('a ghost starts calm, so figures, companions and other players keep the look they had', (): void => {
  const ghost: GhostUniforms = createGhostUniforms(new Color('#9fc4ff'), 0.85);
  assert.equal(ghost.storm.state.value.x, 0);
  assert.ok(STORM_SHADE.includes('if ( uGhostStorm.x > 0.0 )'));
  assert.ok(STORM_BURN.includes('} else {\n  diffuseColor.a *= clamp( 1.0 - uGhostDissolve, 0.0, 1.0 );'));
});

void test('the storm runs on its own clock, stands where the body stands and lets go of its heart after a death', (): void => {
  const storm: GhostStorm = calmStorm();
  const from: number = storm.state.value.y;
  stirStorm(storm, DT, 0.4, BODY);
  assert.equal(storm.state.value.x, 0.4);
  stirStorm(storm, 0, storm.state.value.x, null);
  assert.equal(storm.state.value.x, 0.4);
  assert.ok(Math.abs(storm.state.value.y - from - DT) < 1e-9);
  assert.deepEqual(storm.stand.value.toArray(), [3, 0.5, -2, 1.9]);
  assert.equal(storm.state.value.z, 1);
  let last: number = 1;
  for (let passed: number = 0; passed < GHOST_STORM.lifeFade + DT; passed += DT) {
    stirStorm(storm, DT, 1, { ...BODY, alive: false });
    assert.ok(last - storm.state.value.z < 0.06);
    last = storm.state.value.z;
  }
  assert.equal(last, 0);
  stirStorm(storm, DT, 1, null);
  assert.deepEqual(storm.stand.value.toArray(), [3, 0.5, -2, 1.9]);
});

void test('two ghosts never flicker together', (): void => {
  assert.ok(Math.abs(calmStorm().state.value.y - calmStorm().state.value.y) > 1);
});

void test('the storm is part of the one ghost program and its uniforms are the ones the body moves', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const ghost: GhostUniforms = createGhostUniforms(new Color(1, 1, 1), 1);
  makeGhost(material, createRigGlow(), ghost);
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  const uniforms: Record<string, unknown> = {};
  const made: { readonly uniforms: Record<string, unknown>; readonly vertexShader: string; readonly fragmentShader: string } = { uniforms, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  Reflect.apply(compile, material, [made]);
  assert.equal(made.uniforms['uGhostStorm'], ghost.storm.state);
  assert.equal(made.uniforms['uGhostStand'], ghost.storm.stand);
  assert.ok(made.fragmentShader.includes(STORM_DECLARE));
  assert.ok(made.fragmentShader.indexOf('float ghostFacing') < made.fragmentShader.indexOf('float stormRim'));
  assert.ok(GHOST_SHADE.indexOf('float ghostLuma') < GHOST_SHADE.indexOf('stormCore'));
});

void test('the storm comes up early in a turn, and is whole only when the turn is', (): void => {
  assert.equal(stormRise(0), 0);
  assert.equal(stormRise(1), 1);
  assert.ok(stormRise(0.5) > 0.7);
});
