import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Light } from 'three';
import { DirectionalLight, PointLight, ShaderChunk, SpotLight, Texture } from 'three';
import { WebGLLights } from 'three/src/renderers/webgl/WebGLLights.js';
import { fields, numeric } from '../../sim/content/read.ts';
import { must } from '../../test/support.ts';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { installDarkLightSkip, skipDarkLights } from './dark-lights.ts';
import { installLitLampsFirst, isLit, LIT_LAMPS, stopAtDarkLamp } from './lit-lamps-first.ts';
import { installPointLightLoop, loopPointLights } from './point-light-loop.ts';

const LOOPED: string = loopPointLights(skipDarkLights(threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js')));

installDarkLightSkip();
installPointLightLoop();
installLitLampsFirst();

function sorter(): WebGLLights {
  return new WebGLLights({ has: (): boolean => false, get: (): null => null, init: (): void => undefined });
}

function reds(lights: WebGLLights): number[] {
  return lights.state.point.map((sent: unknown): number => numeric(fields(fields(sent, 'lamp')['color'], 'colour'), 'r', 'colour'));
}

function lamp(red: number, intensity: number = 1): PointLight {
  const light: PointLight = new PointLight(0xffffff, intensity);
  light.color.setRGB(red, 0, 0);
  return light;
}

void test('lamps that are lit come first and keep their order, so the first dark lamp ends the list', (): void => {
  const lights: WebGLLights = sorter();
  lights.setup([lamp(1, 0), lamp(0.25), lamp(0), new DirectionalLight(), lamp(0.5), lamp(1, 0), lamp(0.75, 2)]);
  assert.deepEqual(reds(lights), [0.25, 0.5, 1.5, 0, 0, 0]);
});

void test('a lamp that goes out moves behind and one that lights up moves in front, and no program is built for another number of lamps', (): void => {
  const lights: WebGLLights = sorter();
  const lamps: readonly PointLight[] = [lamp(0.25), lamp(0.5, 0), lamp(0.75)];
  lights.setup([...lamps]);
  const built: number = lights.state.version;
  assert.deepEqual(reds(lights), [0.25, 0.75, 0]);
  const [first, second]: readonly PointLight[] = lamps;
  assert.ok(first !== undefined && second !== undefined);
  first.intensity = 0;
  second.intensity = 1;
  lights.setup([...lamps]);
  assert.deepEqual(reds(lights), [0.5, 0.75, 0]);
  assert.equal(lights.state.version, built);
  assert.equal(lights.state.point.length, lamps.length);
});

void test('a lamp too faint to be seen stands behind the lit ones, where the loop may never reach it', (): void => {
  assert.equal(isLit(lamp(1, LIT_LAMPS.faintest / 2)), false);
  assert.equal(isLit(lamp(1, LIT_LAMPS.faintest * 2)), true);
  const lights: WebGLLights = sorter();
  lights.setup([lamp(1, LIT_LAMPS.faintest / 2), lamp(0), lamp(0.5)]);
  assert.equal(reds(lights)[0], 0.5);
});

void test('a spot light that throws a picture still comes before one that does not', (): void => {
  const lights: WebGLLights = sorter();
  const plain: SpotLight = new SpotLight(0x0000ff);
  const throwing: SpotLight = new SpotLight(0xff0000);
  throwing.map = new Texture();
  const all: Light[] = [plain, lamp(0.5), throwing];
  lights.setup(all);
  assert.equal(all.indexOf(throwing) < all.indexOf(plain), true);
  assert.equal(lights.state.hash.numSpotMaps, 1);
  assert.deepEqual(reds(lights), [0.5]);
});

void test('the shader and the sorting draw the line between lit and dark at the same strength', (): void => {
  const written: number = Number(must(/<= ([\d.]+) \)/.exec(LIT_LAMPS.stop)?.[1], 'limit in the shader'));
  assert.equal(written, LIT_LAMPS.faintest);
  assert.equal(isLit(lamp(1, written)), false);
});

void test('the loop reads each lamp once and stops at the first dark one instead of passing over each of them', (): void => {
  const stopped: string = stopAtDarkLamp(LOOPED);
  assert.deepEqual(missingLines(stopped, [LIT_LAMPS.stop]), []);
  assert.equal(stopped.split('pointLights[ i ]').length, LOOPED.split('pointLights[ i ]').length - 1);
  assert.equal(stopped.includes(LIT_LAMPS.passOver), false);
  assert.equal(stopped.replace(LIT_LAMPS.stop, LIT_LAMPS.passOver), LOOPED);
  assert.equal(stopAtDarkLamp(stopped), stopped);
  assert.throws((): string => stopAtDarkLamp('void main() {}'), /Loop the point lights/);
  assert.deepEqual(missingLines(ShaderChunk.lights_fragment_begin, [LIT_LAMPS.stop]), []);
});

void test('three still sorts lights by whether they carry a map, reads that map only from a spot light, and fills the lamps in that order', (): void => {
  const source: string = threeSource('renderers', 'webgl', 'WebGLLights.js');
  assert.deepEqual(
    missingLines(source, [
      'return ( lightB.castShadow ? 2 : 0 ) - ( lightA.castShadow ? 2 : 0 ) + ( lightB.map ? 1 : 0 ) - ( lightA.map ? 1 : 0 );',
      'lights.sort( shadowCastingAndTexturingLightsFirst );',
      'state.point[ pointLength ] = uniforms;',
    ]),
    [],
  );
  const spot: number = source.indexOf('light.isSpotLight');
  const next: number = source.indexOf('light.isRectAreaLight', spot);
  const elsewhere: string = source.slice(0, spot).replaceAll('light.shadow.map', '') + source.slice(next).replaceAll('light.shadow.map', '');
  assert.ok(spot > 0 && next > spot);
  assert.doesNotMatch(elsewhere, /\blight\.map\b/);
});
