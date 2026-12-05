import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SurfaceGlow } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { glowFragment, glowKey } from './surface-glow.ts';

const TINTED: SurfaceGlow = { color: '#ff5a14', strength: 1.5, cover: 0.95, cracks: 0, scale: 3.6, flow: 0.2, pulse: 0.12, lit: 'tint' };
const MAPPED: SurfaceGlow = { ...TINTED, lit: 'map' };

void test('molten folds retain the texture colour and use its brighter areas as the heat source', (): void => {
  const fragment: string = glowFragment(MAPPED);
  assert.deepEqual(unsafeGlsl(fragment), []);
  assert.match(fragment, /vec2 glowFlowUv = vMapUv \+ .* \+ glowDrift \* /);
  assert.match(fragment, /vec2 glowFoldUv = vMapUv \* .* \+ glowDrift \* /);
  assert.match(fragment, /glowSample = mix\( texture2D\( map, glowFlowUv \)\.rgb, texture2D\( map, glowFoldUv \)\.rgb/);
  assert.match(fragment, /glowLavaHeat = dot\( glowSample, /);
  assert.match(fragment, /glowColour = glowSample \* .* glowPeak/);
  assert.doesNotMatch(fragment, /glowPlates\(|glowRiver/);
});

void test('heat fades into the shore of a mapped surface while its lit crust remains', (): void => {
  assert.match(glowFragment(MAPPED), /float glowShore = smoothstep\( .* groundShare - groundCut \);/);
  assert.match(glowFragment(MAPPED), /diffuseColor\.rgb \*= mix\( .* glowLiquid \* glowShore \);/);
  assert.match(glowFragment(MAPPED), /totalEmissiveRadiance \+= glowColour \* glowShore/);
  assert.match(glowFragment(TINTED), /diffuseColor\.rgb \*= mix\( 1\.0, 0\.45, glowMolten \);/);
  assert.doesNotMatch(glowFragment(TINTED), /glowLavaHeat/);
});

void test('a glow lit by its map compiles apart from the same glow lit by its tint', (): void => {
  assert.notEqual(glowKey(MAPPED), glowKey(TINTED));
});
