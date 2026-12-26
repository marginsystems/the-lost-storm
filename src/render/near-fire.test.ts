import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { threeSource } from '../../test/three-source-support.ts';
import { skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { FAR_LIGHT } from './far-light.ts';
import { NEAR_FIRE, nearFireShare, softNearFires } from './near-fire.ts';
import { patchPropShader } from './prop-surface.ts';

const CHUNK: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
const LIGHT = { acrossTheRoad: 3, inTheBowl: 45, kept: 0.95 } as const;

void test('a fire keeps its reach and stops burning what stands right beside it', (): void => {
  assert.ok(nearFireShare(LIGHT.acrossTheRoad) > LIGHT.kept);
  assert.ok(LIGHT.inTheBowl * nearFireShare(LIGHT.inTheBowl) < NEAR_FIRE.most);
});

void test('the light is softened before it reaches the surface', (): void => {
  const soft: string = softNearFires(CHUNK);
  const read: number = soft.indexOf(NEAR_FIRE.read);
  const softened: number = soft.indexOf('directLight.color /= sqrt');
  const used: number = soft.indexOf('RE_Direct(', read);
  assert.ok(read >= 0 && read < softened && softened < used);
  assert.equal(soft.split('directLight.color /= sqrt').length, 2);
});

void test('both ways the game reads a point light are softened, with and without shadows', (): void => {
  const looped: string = loopPointLights(skipDarkLights(CHUNK));
  const soft: string = softNearFires(looped);
  const reads: number = looped.split(NEAR_FIRE.read).length;
  assert.equal(reads, 3);
  assert.equal(soft.split('directLight.color /= sqrt').length, reads);
  assert.ok(soft.split(NEAR_FIRE.read).slice(1).every((after: string): boolean => after.trimStart().startsWith(`if ( ${FAR_LIGHT.near} ) directLight.color /= sqrt`)));
});

void test('a chunk without point lights is refused', (): void => {
  assert.throws((): string => softNearFires('void main() {}'), /no point light/);
});

void test('every dressed prop uses the softened fire', (): void => {
  const shader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 2, wet: 0.5, ground: 0 });
  assert.match(shader.fragmentShader, /directLight\.color \/= sqrt/);
});
