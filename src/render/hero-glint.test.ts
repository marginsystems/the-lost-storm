import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { threeSource } from '../../test/three-source-support.ts';
import { dimHeroGlint, HERO_GLINT, HERO_GLINT_UNIFORMS, HERO_LIGHT_AT } from './hero-glint.ts';
import { GUARDED_CALL, skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { patchLandscape } from './landscape.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchGroundShader } from './wet-ground.ts';

const CHUNK: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
const INSTALLED: string = loopPointLights(skipDarkLights(CHUNK));

void test('only the light that follows the hero loses its glint, and only after it has lit the floor', (): void => {
  const dimmed: string = dimHeroGlint(CHUNK);
  const loop: number = dimmed.indexOf(HERO_GLINT.loop);
  const kept: number = dimmed.indexOf('heroGlintBefore = reflectedLight.directSpecular;');
  const read: number = dimmed.indexOf(HERO_GLINT.read);
  const lit: number = dimmed.indexOf(HERO_GLINT.lit, kept);
  const taken: number = dimmed.indexOf('distance( pointLight.position, heroGlintAt )');
  const end: number = dimmed.indexOf('#pragma unroll_loop_end', loop);
  assert.ok(loop >= 0 && loop < kept && kept < read && read < lit && lit < taken && taken < end);
});

void test('in the loop the game installs, a dark light is still skipped and the glint is taken after its guard', (): void => {
  const dimmed: string = dimHeroGlint(INSTALLED);
  assert.ok(dimmed.includes(`heroGlintBefore = reflectedLight.directSpecular;\n\t\t${HERO_GLINT.read}\n\t\t${GUARDED_CALL}\n\t\tif ( distance( pointLight.position, heroGlintAt )`));
});

void test('nothing is declared inside the loop, because three.js repeats its body once for every light', (): void => {
  const dimmed: string = dimHeroGlint(CHUNK);
  const start: number = dimmed.indexOf('#pragma unroll_loop_start', dimmed.indexOf(HERO_GLINT.loop));
  const body: string = dimmed.slice(start, dimmed.indexOf('#pragma unroll_loop_end', start));
  assert.doesNotMatch(body, /\bvec3\s+\w+\s*=/);
});

void test('the rest of the lights chunk is untouched', (): void => {
  const dimmed: string = dimHeroGlint(CHUNK);
  assert.equal(dimmed.slice(dimmed.indexOf('SpotLight spotLight;')), CHUNK.slice(CHUNK.indexOf('SpotLight spotLight;')));
  assert.throws((): string => dimHeroGlint('void main() {}'), /no point light loop/);
});

void test('a wet floor reads where the hero light stands', (): void => {
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchGroundShader(shader, 0.6);
  patchLandscape(shader, false);
  assert.match(shader.fragmentShader, /uniform vec3 uHeroLightAt;/);
  assert.equal(shader.fragmentShader.split('uHeroLightAt, 1.0').length, 2);
  assert.equal(HERO_GLINT_UNIFORMS['uHeroLightAt'], HERO_LIGHT_AT);
});
