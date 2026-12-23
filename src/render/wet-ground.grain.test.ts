import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { grainShine, patchGroundShader, WET_GROUND } from './wet-ground.ts';

function patched(): string {
  const shader: { vertexShader: string; fragmentShader: string } = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  patchGroundShader(shader, 0.6);
  return shader.fragmentShader;
}

void test('wet gravel spreads its shine by how much it turns within a pixel, after the bumps are in and before the light', (): void => {
  const fragment: string = patched();
  const shine: number = fragment.indexOf(grainShine());
  assert.ok(shine > fragment.indexOf('groundTurned( vNormalMapUv )'));
  assert.ok(shine > fragment.indexOf('#include <roughnessmap_fragment>'));
  assert.ok(shine < fragment.indexOf('#include <lights_physical_fragment>'));
});

function gloss(rough: number, turn: number): number {
  return Math.min(1, rough ** 4 + Math.min(WET_GROUND.grainMost, WET_GROUND.grainSpread * turn)) ** 0.25;
}

void test('ground that does not turn keeps the gloss it had, and no ground turns dull', (): void => {
  assert.ok(Math.abs(gloss(0.1, 0) - 0.1) < 1e-9);
  assert.ok(gloss(0.3, 10) < 0.7);
  assert.ok(gloss(0.3, 0.2) > gloss(0.3, 0.02));
});

void test('damp ground keeps most of its colour, its bumps and a broad shine, so it never reads as a black hole', (): void => {
  const { puddleDarken, puddleFlatten, puddleGloss }: Readonly<Record<'puddleDarken' | 'puddleFlatten' | 'puddleGloss', number>> = WET_GROUND;
  assert.ok(puddleDarken > 0.8);
  assert.ok(puddleFlatten < 0.5);
  assert.ok(puddleGloss > 0.3);
});
