import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { PerspectiveCamera, PointLight } from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { markLamp, PACKED_LAMPS, packedRows } from './packed-lamps.ts';

const REACH: number = 7;
const ROW: number = 8;

function lamp(red: number, intensity: number, reach: number): PointLight {
  const light: PointLight = new PointLight(0xffffff, intensity, reach, 1.4);
  light.color.setRGB(red, 0.3, 0.1);
  light.updateMatrixWorld();
  return light;
}

function reaches(lamps: PointLight[]): number[] {
  const lights: WebGLLights = new WebGLLights({ has: (): boolean => false, get: (): null => null, init: (): void => undefined });
  lights.setup(lamps);
  lights.setupView(lamps, new PerspectiveCamera());
  const rows: Float32Array = packedRows(lights.state.point);
  return lamps.map((_: PointLight, index: number): number => rows[index * ROW + REACH] ?? 0);
}

afterEach((): void => markLamp(null));

void test('the marked lamp is sent with its reach turned round, and no other lamp is', (): void => {
  const hero: PointLight = lamp(0.7, 1.3, 9);
  const lamps: PointLight[] = [lamp(0.7, 1.3, 8), hero, lamp(0.6, 1.3, 9), lamp(0.7, 1.2, 9)];
  assert.deepEqual(reaches(lamps), [8, 9, 9, 9]);
  markLamp(hero);
  assert.deepEqual(reaches(lamps), [8, -9, 9, 9]);
});

void test('the mark follows the lamp while its colour, strength, reach and falloff change', (): void => {
  const hero: PointLight = lamp(0.7, 1.3, 9);
  const other: PointLight = lamp(0.5, 2, 6);
  markLamp(hero);
  for (const [intensity, distance, decay] of [[0.37, 9, 1.4], [2.9, 11.3, 1.17], [1 / 3, 0.1, 2]] as const) {
    Object.assign(hero, { intensity, distance, decay });
    hero.color.multiplyScalar(0.93);
    assert.deepEqual(reaches([other, hero]), [6, -Math.fround(distance)]);
  }
});

void test('a marked lamp that is dark ends the list like any other', (): void => {
  const hero: PointLight = lamp(0.7, 0, 9);
  markLamp(hero);
  assert.deepEqual(reaches([hero]), [0]);
});

void test('the shader reads the reach the right way round and tells the marked lamp by its sign', (): void => {
  assert.ok(PACKED_LAMPS.read.includes('pointLight.distance = abs( lampAt.w );'));
  assert.equal(PACKED_LAMPS.marked, 'lampAt.w < 0.0');
  assert.ok(PACKED_LAMPS.read.indexOf('vec4 lampAt =') < PACKED_LAMPS.read.indexOf('abs( lampAt.w )'));
});
