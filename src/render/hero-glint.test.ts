import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { threeSource } from '../../test/three-source-support.ts';
import { FAR_LIGHT } from './far-light.ts';
import { calmGlint, calmGlints, HERO_GLINT, HERO_GLINT_HEAD, HERO_GLINT_UNIFORMS, HERO_LIGHT_AT } from './hero-glint.ts';
import { STAGE } from './stage.ts';
import { GUARDED_CALL, skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { patchLandscape } from './landscape.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchPropShader } from './prop-surface.ts';
import { patchGroundShader } from './wet-ground.ts';

const CHUNK: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
const INSTALLED: string = loopPointLights(skipDarkLights(CHUNK));
const GLINT = { soft: 0.5, kept: 0.95, strong: [2, 40, 9000] } as const;

void test('a glint keeps its look while it is soft and never gets brighter than the bloom asks for', (): void => {
  assert.ok(calmGlint(GLINT.soft) > GLINT.soft * GLINT.kept);
  for (const strong of GLINT.strong) assert.ok(calmGlint(strong) <= HERO_GLINT.most);
  assert.ok(calmGlint(GLINT.strong[0]) > calmGlint(GLINT.soft));
  assert.ok(HERO_GLINT.most < STAGE.bloomThreshold);
});

void test('every point light has its own glint calmed after it has lit the surface, and the light that follows the hero shows least', (): void => {
  for (const [chunk, call] of [[CHUNK, HERO_GLINT.lit], [INSTALLED, GUARDED_CALL]] as const) {
    const calm: string = calmGlints(chunk);
    const loop: string = calm.slice(calm.indexOf(HERO_GLINT.loop), calm.indexOf(HERO_GLINT.after));
    const lights: number = loop.split(HERO_GLINT.lit).length - 1;
    assert.ok(lights > 0);
    assert.equal(loop.split(`glintBefore = reflectedLight.directSpecular;\n\t\t${HERO_GLINT.read}`).length - 1, lights);
    assert.equal(loop.split(`${call}\n\t\tglintNow = reflectedLight.directSpecular - glintBefore;`).length - 1, lights);
    assert.equal(loop.split('distance( pointLight.position, heroGlintAt )').length - 1, lights);
    assert.equal(loop.split(`if ( ${FAR_LIGHT.near} ) glintNow /= sqrt`).length - 1, lights);
  }
});

void test('nothing is declared inside the loop, because three.js repeats its body once for every light', (): void => {
  const calm: string = calmGlints(CHUNK);
  const start: number = calm.indexOf('#pragma unroll_loop_start', calm.indexOf(HERO_GLINT.loop));
  const body: string = calm.slice(start, calm.indexOf('#pragma unroll_loop_end', start));
  assert.doesNotMatch(body, /\b(?:float|vec3)\s+\w+\s*=/);
});

void test('the rest of the lights chunk is untouched', (): void => {
  const calm: string = calmGlints(CHUNK);
  assert.equal(calm.slice(calm.indexOf(HERO_GLINT.after)), CHUNK.slice(CHUNK.indexOf(HERO_GLINT.after)));
  assert.throws((): string => calmGlints('void main() {}'), /no point light loop/);
});

void test('a wet prop calms its glints and declares the hero light once, also under a second patch', (): void => {
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  assert.match(shader.fragmentShader, /glintNow \/= sqrt/);
  assert.equal(shader.uniforms['uHeroLightAt'], HERO_LIGHT_AT);
  assert.match(HERO_GLINT_HEAD, /^#ifndef HERO_GLINT\n#define HERO_GLINT\n/);
});

void test('a wet floor reads where the hero light stands', (): void => {
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchGroundShader(shader, 0.6);
  patchLandscape(shader, false);
  assert.match(shader.fragmentShader, /uniform vec3 uHeroLightAt;/);
  assert.equal(shader.fragmentShader.split('uHeroLightAt, 1.0').length, 2);
  assert.equal(HERO_GLINT_UNIFORMS['uHeroLightAt'], HERO_LIGHT_AT);
});
