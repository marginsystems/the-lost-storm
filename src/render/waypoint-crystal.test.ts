import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { climbingGlow } from './marker-awaken.ts';
import type { ShaderText } from './place-carving.ts';
import { SOCKETED_CRYSTAL } from './waypoint-crystal.ts';

void test('a turning waypoint keeps the bronze on its local facets, before indirect and live light', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  climbingGlow(material, { uClimb: { value: 1 }, uClimbFeather: { value: 1 } }, SOCKETED_CRYSTAL);
  assert.equal(material.customProgramCacheKey(), 'marker-climb|socketed-crystal');
  material.dispose();
  const shader: ShaderText = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  SOCKETED_CRYSTAL.apply(shader);
  assert.match(shader.vertexShader, /vCrystal = position;/);
  const fragment: string = shader.fragmentShader;
  const start: number = fragment.indexOf('vec3 shard = vCrystal;');
  const normal: number = fragment.indexOf('#include <normal_fragment_begin>');
  assert.ok(normal > 0 && normal < start);
  assert.ok(fragment.indexOf('metalnessFactor = mix(') > start);
  assert.ok(fragment.indexOf('#include <lights_physical_fragment>') > start);
  assert.doesNotMatch(fragment, /\$\w+\./);
  assert.deepEqual(unsafeGlsl(fragment), []);
});
