import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { createFloorMaterial, floorProgramKey, patchFloorShader } from './floor-material.ts';

const LAYER: FloorLayerLook = { tint: '#ffffff', shade: 0.8, roughness: 1, normalScale: 1, scale: 0.25, glow: null };

function layout(tiled: boolean): FloorLayout {
  return { layers: [LAYER, LAYER], fringes: [1], blends: [0], fringeOrder: [0], blendOrder: [0], wet: 0.35, tiled };
}

function fragment(tiled: boolean): string {
  const shader: Pick<WebGLProgramParametersWithUniforms, 'vertexShader' | 'fragmentShader'> = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  patchFloorShader(shader, layout(tiled));
  return shader.fragmentShader;
}

void test('a tiled floor breaks its edges along the grain of each layer, as the layered tiles do, and a cave floor does not', (): void => {
  assert.ok(fragment(true).includes('share += floorRelief'));
  assert.ok(fragment(true).indexOf('share += floorRelief') < fragment(true).indexOf('float cover = part'));
  assert.ok(!fragment(false).includes('floorRelief'));
  assert.deepEqual(unsafeGlsl(fragment(true)), []);
});

void test('a tiled floor and a cave floor never share a program', (): void => {
  assert.notEqual(floorProgramKey(layout(true)), floorProgramKey(layout(false)));
  assert.notEqual(createFloorMaterial(layout(true)).material.customProgramCacheKey(), createFloorMaterial(layout(false)).material.customProgramCacheKey());
});
