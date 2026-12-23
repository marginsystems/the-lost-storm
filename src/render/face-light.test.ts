import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { threeSource } from '../../test/three-source-support.ts';
import { skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { FACE_LIGHT, faceLitLights } from './face-light.ts';
import { patchPropShader } from './prop-surface.ts';

const CHUNK: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');

function pointLights(chunk: string): string {
  return chunk.slice(chunk.indexOf('PointLight pointLight;'), chunk.indexOf('SpotLight spotLight;'));
}

void test('the storm light fades out on a face that turns away from it before its shadow is read', (): void => {
  const lit: string = faceLitLights(CHUNK);
  const read: number = lit.indexOf(FACE_LIGHT.read);
  const faded: number = lit.indexOf('dot( faceLightNormal, directLight.direction )');
  const shadowed: number = lit.indexOf('directionalLightShadow = directionalLightShadows[ i ];');
  assert.ok(read >= 0 && read < faded && faded < shadowed);
  assert.equal(lit.split('faceLightNormal = normalize').length, 2);
});

void test('the chunk the game installs is softened the same way', (): void => {
  const installed: string = loopPointLights(skipDarkLights(CHUNK));
  assert.equal(faceLitLights(installed).length - installed.length, faceLitLights(CHUNK).length - CHUNK.length);
});

void test('point lights keep their own maths', (): void => {
  const lit: string = faceLitLights(CHUNK);
  assert.equal(pointLights(lit), pointLights(CHUNK));
});

void test('a chunk without the loop is refused', (): void => {
  assert.throws((): string => faceLitLights('void main() {}'), /no directional light loop/);
});

void test('every dressed prop uses the softened light', (): void => {
  const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  assert.doesNotMatch(shader.fragmentShader, /#include <lights_fragment_begin>/);
  assert.match(shader.fragmentShader, /faceLightNormal/);
});
