import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunk } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { GUARDED_CALL, installDarkLightSkip, skipDarkLights } from './dark-lights.ts';
import { installPointLightLoop, loopPointLights, POINT_LIGHT_LOOP } from './point-light-loop.ts';

const GUARDED: string = skipDarkLights(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js'));

function between(text: string, from: string, to: string): string {
  const start: number = text.indexOf(from);
  const end: number = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `nothing between ${from} and ${to}`);
  return text.slice(start, end);
}

void test('point lights without shadows are read in one loop that passes over a light that is off', (): void => {
  const looped: string = between(loopPointLights(GUARDED), POINT_LIGHT_LOOP.mark, '#else');
  assert.deepEqual(missingLines(looped, ['if ( pointLights[ i ].color == vec3( 0.0 ) ) continue;', 'getPointLightInfo( pointLight, geometryPosition, directLight );', GUARDED_CALL]), []);
  assert.doesNotMatch(looped, /#pragma/);
});

void test('point lights with shadows keep the loop three unrolls, and nothing else in the chunk moves', (): void => {
  const looped: string = loopPointLights(GUARDED);
  const start: number = looped.indexOf(POINT_LIGHT_LOOP.mark);
  const kept: number = looped.indexOf(POINT_LIGHT_LOOP.start);
  const end: number = looped.indexOf(POINT_LIGHT_LOOP.end, kept) + POINT_LIGHT_LOOP.end.length;
  assert.equal(looped.slice(0, start) + looped.slice(kept, end) + looped.slice(end).replace('\n\n\t#endif', ''), GUARDED);
});

void test('the light that is read is worked out by the same three functions as before', (): void => {
  assert.deepEqual(missingLines(between(GUARDED, 'PointLight pointLight;', 'SpotLight spotLight;'), ['pointLight = pointLights[ i ];', 'getPointLightInfo( pointLight, geometryPosition, directLight );']), []);
  assert.deepEqual(
    missingLines(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_pars_begin.glsl.js'), [
      'uniform PointLight pointLights[ NUM_POINT_LIGHTS ];',
      'light.color = pointLight.color;',
      'light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );',
    ]),
    [],
  );
});

void test('the loop is installed once, and only over guarded calls', (): void => {
  installDarkLightSkip();
  installPointLightLoop();
  const once: string = ShaderChunk.lights_fragment_begin;
  installDarkLightSkip();
  installPointLightLoop();
  assert.equal(ShaderChunk.lights_fragment_begin, once);
  assert.throws((): string => loopPointLights('void main() {}'), /dark lights/);
  assert.throws((): string => loopPointLights(GUARDED_CALL), /no point light loop/);
});
