import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, DirectionalLight, Group, HemisphereLight, Mesh } from 'three';
import { solidShot } from './shot-bodies.ts';
import { followSceneLight, SOLID_LIGHT } from './solid-light.ts';

const NIGHT: number = 0x3355aa;

void test('a flying stone takes the light of the place it flies through, and brightens with the lightning', (): void => {
  const scene: Group = new Group();
  const sky: HemisphereLight = new HemisphereLight(NIGHT, 0x101010, 2);
  const key: DirectionalLight = new DirectionalLight(NIGHT, 3);
  scene.add(new Mesh(), sky, key);
  const follow = followSceneLight(scene);
  follow();
  const night: Color = SOLID_LIGHT.uKey.value.clone();
  assert.ok(night.b > night.r * 3);
  assert.ok(Math.abs(night.b - (new Color(NIGHT).b * 3) / Math.PI) < 0.0001);
  key.intensity = 9;
  follow();
  assert.ok(SOLID_LIGHT.uKey.value.b > night.b * 2.9);
});

void test('every solid shot reads the same light, so one update lights them all', (): void => {
  const { uniforms } = solidShot('stone', new Color(1, 1, 1)).material;
  assert.equal(uniforms['uKey'], SOLID_LIGHT.uKey);
  assert.equal(uniforms['uSky'], SOLID_LIGHT.uSky);
  assert.equal(uniforms['uGround'], SOLID_LIGHT.uGround);
});

void test('a scene with no light in it keeps the last light instead of turning shots black', (): void => {
  const before: Color = SOLID_LIGHT.uKey.value.clone();
  followSceneLight(new Group())();
  assert.ok(SOLID_LIGHT.uKey.value.equals(before));
});
