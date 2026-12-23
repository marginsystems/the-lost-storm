import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DirectionalLight, MeshStandardMaterial, Scene, ShaderChunk, ShaderLib } from 'three';
import type { Object3D } from 'three';
import { FACE_LIGHT } from '../render/face-light.ts';
import { patchPropShader } from '../render/prop-surface.ts';
import type { ShaderSource } from '../render/prop-surface.ts';
import { LOBBY_BACK_LIGHT, softBackLight, withSoftBackLight } from './lobby-back-light.ts';
import { createLobbyLights, LOBBY_LIGHTS } from './lobby-lights.ts';

const SOFTER: string = `#if UNROLLED_LOOP_INDEX == ${LOBBY_BACK_LIGHT.slot}\ndirectLight.color *=`;

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

void test('the light the scenery gets less of is the one behind the hero, in the order three.js numbers them', (): void => {
  const scene: Scene = new Scene();
  createLobbyLights(scene);
  const suns: readonly Object3D[] = scene.children.filter((child: Object3D): boolean => child instanceof DirectionalLight);
  assert.deepEqual(suns[LOBBY_BACK_LIGHT.slot]?.position.toArray(), [...LOBBY_LIGHTS.rim.at]);
  assert.ok(suns.every((sun: Object3D): boolean => sun.castShadow));
  assert.match(ShaderChunk.lights_fragment_begin, /UNROLLED_LOOP_INDEX/);
});

void test('a piece softens that light once, before the light is used, with or without the prop shader under it', (): void => {
  const dressed: ShaderSource = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchPropShader(dressed, { tileMetres: 1, wet: 0, ground: 0 });
  for (const plain of [ShaderLib.standard.fragmentShader, dressed.fragmentShader]) {
    const lit: string = softBackLight(plain);
    assert.equal(count(lit, SOFTER), 1);
    const at: number = lit.indexOf(SOFTER);
    assert.ok(lit.lastIndexOf(FACE_LIGHT.read, at) >= 0 && at < lit.indexOf('RE_Direct( directLight', at));
    assert.equal(count(lit, LOBBY_BACK_LIGHT.include), 0);
  }
  assert.throws((): string => softBackLight('void main() {}'), /no directional light/);
});

void test('a softened material never shares a shader with one that is not', (): void => {
  const plain: MeshStandardMaterial = new MeshStandardMaterial();
  const before: string = plain.customProgramCacheKey();
  assert.notEqual(withSoftBackLight(plain).customProgramCacheKey(), before);
});
