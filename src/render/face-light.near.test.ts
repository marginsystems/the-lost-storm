import assert from 'node:assert/strict';
import { test } from 'node:test';
import { threeSource } from '../../test/three-source-support.ts';
import { skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { FACE_LIGHT, faceLitLights } from './face-light.ts';
import { FAR_LIGHT } from './far-light.ts';

const CHUNK: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
const FADE: RegExp = /receiveShadow \? smoothstep\( ([\d.]+), ([\d.]+), dot\( faceLightNormal, ([^;]+?) \) \) : 1\.0;/g;

void test('without a far lamp the fade of the one storm light is known before the first lamp, and no lamp asks for a face', (): void => {
  for (const chunk of [CHUNK, loopPointLights(skipDarkLights(CHUNK))]) {
    const lit: string = faceLitLights(chunk, false);
    const lamps: string = lit.slice(lit.indexOf('PointLight pointLight;'), lit.indexOf('SpotLight spotLight;'));
    assert.ok(!lamps.includes('faceLightNormal') && !lit.includes(FAR_LIGHT.far));
    const known: number = lit.indexOf('float faceFade = receiveShadow ?');
    assert.ok(lit.indexOf(FACE_LIGHT.face) < known && known < lit.indexOf('PointLight pointLight;'));
    assert.ok(lit.indexOf('directLight.color *= faceFade;') > lit.indexOf(FACE_LIGHT.read));
  }
});

void test('the fade is the same number as with a far lamp, and several storm lights still get one each', (): void => {
  const near: readonly RegExpMatchArray[] = [...faceLitLights(CHUNK, false).matchAll(FADE)];
  const [any]: readonly RegExpMatchArray[] = [...faceLitLights(CHUNK).matchAll(FADE)];
  assert.deepEqual(near.map((found: RegExpMatchArray): string | undefined => found[3]), ['directionalLights[ 0 ].direction', 'directLight.direction']);
  for (const found of near) assert.deepEqual([found[1], found[2]], [any?.[1], any?.[2]]);
  const { single }: typeof FACE_LIGHT = FACE_LIGHT;
  assert.equal(faceLitLights(CHUNK, false).split(single).length, 3);
  assert.match(CHUNK, /directionalLight = directionalLights\[ i \];\s+getDirectionalLightInfo\( directionalLight, directLight \);/);
  assert.match(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_pars_begin.glsl.js'), /light\.direction = directionalLight\.direction;/);
});
