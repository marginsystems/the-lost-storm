import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { PointLight } from 'three';
import { threeSource } from '../../test/three-source-support.ts';
import { skipDarkLights } from '../three-kit/dark-lights.ts';
import { stopAtDarkLamp } from '../three-kit/lit-lamps-first.ts';
import { markLamp, PACKED_LAMPS, packedRows, readRows } from '../three-kit/packed-lamps.ts';
import { loopPointLights, POINT_LIGHT_LOOP } from '../three-kit/point-light-loop.ts';
import { calmGlints, dullGlintOf, HERO_GLINT, HERO_LIGHT_AT } from './hero-glint.ts';

const INSTALLED: string = readRows(stopAtDarkLamp(loopPointLights(skipDarkLights(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js')))));
const ASKED: string = [
  HERO_GLINT.packed,
  `if ( ${PACKED_LAMPS.marked} ) glintNow *= 0.1;`,
  '#else',
  'if ( distance( pointLight.position, heroGlintAt ) < 0.25 ) glintNow *= 0.1;',
  '#endif',
].join('\n\t\t');

afterEach((): void => markLamp(null));

void test('a shader with the packed list knows the hero lamp by its mark, any other by its place', (): void => {
  const calm: string = calmGlints(INSTALLED, '0.1');
  const loop: string = calm.slice(calm.indexOf(HERO_GLINT.loop), calm.indexOf(HERO_GLINT.after));
  const lamps: number = loop.split(HERO_GLINT.lit).length - 1;
  assert.equal(lamps, 2);
  assert.equal(loop.split(ASKED).length - 1, lamps);
  assert.equal(HERO_GLINT.packed, `#if defined( ${PACKED_LAMPS.define} ) && NUM_POINT_LIGHT_SHADOWS == 0`);
  assert.match(loop.slice(0, loop.indexOf(ASKED)), /#if NUM_POINT_LIGHT_SHADOWS == 0[^#]*#ifdef PACKED_LAMPS[^#]*vec4 lampAt =/);
});

void test('a lamp out of reach is passed over before its light is worked out, whichever way the lamps are read', (): void => {
  const calm: string = calmGlints(INSTALLED, '0.1');
  const loop: string = calm.slice(calm.indexOf(POINT_LIGHT_LOOP.mark), calm.indexOf(POINT_LIGHT_LOOP.start));
  const skip: number = loop.indexOf('dot( toLamp, toLamp ) > pointLight.distance');
  assert.ok(loop.indexOf('pointLight.distance = abs( lampAt.w );') > 0);
  assert.ok(skip > loop.indexOf(PACKED_LAMPS.read) + PACKED_LAMPS.read.length - 1);
  assert.ok(loop.indexOf('continue;', skip) < loop.indexOf(HERO_GLINT.read));
  assert.equal(calm.split('vec3 toLamp =').length, 2);
});

void test('the lamp that follows the hero is marked where it stands', (): void => {
  const hero: PointLight = new PointLight(0xffddaa, 1.5, 9, 1.4);
  hero.position.set(3, 2, -4);
  dullGlintOf(hero);
  assert.ok(HERO_LIGHT_AT.value.equals(hero.position));
  const { position, distance, decay }: PointLight = hero;
  const rows: Float32Array = packedRows([{ position, color: hero.color.clone().multiplyScalar(hero.intensity), distance, decay }]);
  assert.equal(rows[7], -9);
});
