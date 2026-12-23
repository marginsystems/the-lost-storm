import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { CHIP_FACETS, CHIP_FRAGMENT, CHIP_VERTEX } from './chip-facets.ts';
import type { HitBurst } from './hit-burst.ts';
import { createHitBurst } from './hit-burst.ts';
import { SOLID_LIGHT } from './solid-light.ts';

void test('what breaks off a body or the floor is lit by the place it flies through', (): void => {
  const burst: HitBurst = createHitBurst(new Group());
  const { uniforms, fragmentShader } = burst.mesh.material;
  assert.equal(uniforms['uKey'], SOLID_LIGHT.uKey);
  assert.equal(uniforms['uSky'], SOLID_LIGHT.uSky);
  assert.equal(uniforms['uGround'], SOLID_LIGHT.uGround);
  assert.ok(fragmentShader.includes('light = chipLight(') && fragmentShader.includes('light = dustLight('));
});

void test('a chip keeps its corners inside the square it is drawn on, and no two sides fall together', (): void => {
  const { nearest, farthest, uneven }: Readonly<Record<'nearest' | 'farthest' | 'uneven', number>> = CHIP_FACETS;
  assert.ok(nearest > 0 && nearest < farthest && farthest < 1);
  assert.ok(uneven > 0 && uneven < 1);
});

void test('light that glows by itself takes no colour from the place', (): void => {
  const { dustFrom, dustFull }: Readonly<Record<'dustFrom' | 'dustFull', number>> = CHIP_FACETS;
  assert.ok(dustFrom > 0 && dustFrom < dustFull);
});

void test('the facets never take a power of a value that can be negative', (): void => {
  assert.deepEqual(unsafeGlsl(CHIP_FRAGMENT), []);
  assert.deepEqual(unsafeGlsl(CHIP_VERTEX), []);
});
