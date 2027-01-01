import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { glsl } from './glsl.ts';
import { patchRainShader, RAIN_COAT, type RainBed } from './rain-coat.ts';
import { GLOW_CLOCK } from './surface-glow.ts';

const BEDS: readonly RainBed[] = ['tile', 'lake', 'layers'];

function wetShader(kind: RainBed): string {
  const shader: Parameters<typeof patchRainShader>[0] = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchRainShader(shader, kind, 0.8, GLOW_CLOCK);
  return shader.fragmentShader;
}

void test('water that mirrors nothing is clear, and it darkens only as far as the reflection shows', (): void => {
  const dark: { readonly clearDarken: number; readonly poolDarken: number } = RAIN_COAT;
  assert.ok(dark.clearDarken > dark.poolDarken);
  for (const kind of BEDS) {
    assert.ok(wetShader(kind).includes(`float rainShade = mix( ${glsl(dark.clearDarken)}, ${glsl(dark.poolDarken)}, uRainShow );`));
  }
});

void test('a film of water over a patch keeps the colour of the ground', (): void => {
  assert.doesNotMatch(wetShader('film'), /rainShade/);
});
