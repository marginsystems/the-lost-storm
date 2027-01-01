import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { patchRainShader, type RainBed } from './rain-coat.ts';
import { RAIN_MIRROR_UNIFORMS } from './rain-mirror.ts';
import { rainWaves } from './rain-steps.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

interface Shader {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

function shaderFor(kind: RainBed, wet: number): Shader {
  const shader: Shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchRainShader(shader, kind, wet, GLOW_CLOCK);
  return shader;
}

void test('rain disturbs the normal before lighting, and a floor reads its reflection before the lamps while a film reads it after them', (): void => {
  for (const kind of ['tile', 'lake', 'layers', 'film'] as const) {
    const shader: Shader = shaderFor(kind, 0.8);
    const source: string = shader.fragmentShader;
    const mirrored: readonly string[] = ['textureLod( uRainMirror', 'rainFresnel ='];
    const lit: readonly string[] = ['#include <lights_fragment_begin>', 'vec3 outgoingLight ='];
    const laid: readonly string[] = kind === 'film' ? [...lit, ...mirrored] : [...mirrored, ...lit];
    const order = ['rainSlope = rainWakes(', 'normal = normalize( normal - mat3( viewMatrix )', '#include <lights_physical_fragment>', ...laid, '#include <opaque_fragment>'].map((word: string): number => source.indexOf(word));
    assert.ok(order.every((at: number): boolean => at > 0));
    assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
    assert.deepEqual(unsafeGlsl(source), []);
    assert.equal(shader.uniforms['uRainWaves']?.value, rainWaves(GLOW_CLOCK.value));
    assert.equal(shader.uniforms['uRainTime'], GLOW_CLOCK);
    assert.equal(shader.uniforms['uRainMirror'], RAIN_MIRROR_UNIFORMS.uRainMirror);
  }
});

void test('dry floors have no mirror sampler or wake loop', (): void => {
  for (const wet of [0.1, 0.3]) {
    const dry: Shader = shaderFor('tile', wet);
    assert.deepEqual(dry.uniforms, {});
    assert.equal(dry.fragmentShader, ShaderLib.standard.fragmentShader);
  }
});

void test('flooded ground follows material boundaries and small depressions follow the local stone relief', (): void => {
  const flood: Shader = shaderFor('tile', 0.8);
  const water: Shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchRainShader(water, 'tile', 0.8, GLOW_CLOCK, true);
  assert.equal(flood.uniforms['uRainSheet']?.value, 0);
  assert.equal(water.uniforms['uRainSheet']?.value, 1);
  assert.equal(flood.fragmentShader, water.fragmentShader);
  assert.match(water.fragmentShader, /rainSolid = clamp\( uRainSheet,/);
  assert.match(water.fragmentShader, /rainDepthHere \+= .*groundCrack/);
  const layered: Shader = shaderFor('layers', 0.8);
  assert.match(layered.fragmentShader, /rainSolid = clamp\( floorWater.x,/);
  assert.match(layered.fragmentShader, /rainDepthHere \+= .*floorWater.y/);
});
