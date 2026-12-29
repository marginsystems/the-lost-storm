import assert from 'node:assert/strict';
import { test } from 'node:test';
import { threeSource } from '../../test/three-source-support.ts';
import { skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights, POINT_LIGHT_LOOP } from '../three-kit/point-light-loop.ts';
import { faceLitLights } from './face-light.ts';
import { calmGlints, HERO_GLINT } from './hero-glint.ts';
import { softNearFires } from './near-fire.ts';

void test('wet surfaces reject out-of-range lamps only inside the dynamic point light loop', (): void => {
  const base: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
  const lights: string = loopPointLights(skipDarkLights(base));
  assert.doesNotMatch(calmGlints(base), /toLamp/);
  for (const source of [calmGlints(lights), softNearFires(calmGlints(faceLitLights(lights)))]) {
    const start: number = source.indexOf(POINT_LIGHT_LOOP.mark);
    const end: number = source.indexOf('#else', start);
    const loop: string = source.slice(start, end);
    const guard: number = loop.indexOf('if ( pointLight.distance > 0.0 && dot( toLamp, toLamp )');
    assert.ok(loop.indexOf('pointLight = pointLights[ i ];') > 0 && guard > loop.indexOf('pointLight = pointLights[ i ];'));
    assert.ok(loop.indexOf('continue;', guard) > guard && loop.indexOf('continue;', guard) < loop.indexOf(HERO_GLINT.read));
    assert.doesNotMatch(source.slice(end), /toLamp/);
  }
  const attenuation: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_pars_begin.glsl.js');
  assert.match(attenuation, /saturate\(\s*1\.0\s*-\s*pow4\(\s*lightDistance\s*\/\s*cutoffDistance/);
  assert.ok(HERO_GLINT.rangeMargin > 1 && HERO_GLINT.rangeMargin < 1.001);
});
