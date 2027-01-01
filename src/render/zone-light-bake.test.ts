import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Texture } from 'three';
import { DataTexture, MeshStandardMaterial, ShaderLib } from 'three';
import type { LightBakes } from './zone-light-bakes.ts';
import { patchBounceShader } from '../three-kit/bounce-light/three-adapter.ts';
import { SKILL_LIGHT_UNIFORMS } from './skill-lights.ts';
import { createZoneLightBake, patchZoneLightMaterial, patchZoneLightShader, withZoneLightSuspended, ZONE_LIGHT, ZONE_LIGHT_UNIFORMS, zoneLightStrength } from './zone-light-bake.ts';
import { patchZoneBounceMaterial, ZONE_BOUNCE_UNIFORMS } from './zone-bounce.ts';

const BAKES: LightBakes = { zones: { cave: { x: 0, z: 0, width: 40, depth: 20, texel: 0.5, fingerprint: 'f' } } };

interface FakeLoader {
  readonly asked: string[];
  readonly texture: DataTexture;
  disposed: number;
  finish: () => void;
  load(path: string): Promise<Texture>;
}

function fakeLoader(): FakeLoader {
  const texture: DataTexture = new DataTexture(new Uint8Array([10, 20, 30, 200]), 1, 1);
  const loader: FakeLoader = {
    asked: [],
    texture,
    disposed: 0,
    finish: (): void => undefined,
    load(path: string): Promise<Texture> {
      loader.asked.push(path);
      return new Promise<Texture>((resolve: (value: Texture) => void): void => {
        loader.finish = (): void => resolve(texture);
      });
    },
  };
  texture.addEventListener('dispose', (): void => {
    loader.disposed += 1;
  });
  return loader;
}

void test('three.js physical shader still has the line the zone lightmap splices before', (): void => {
  assert.ok(ShaderLib.physical.fragmentShader.includes(ZONE_LIGHT.fragmentAnchor));
});

void test('a patched floor material keeps one program key whether or not a map is loaded, and patching twice changes nothing', (): void => {
  const material: MeshStandardMaterial = patchZoneLightMaterial(patchZoneBounceMaterial(new MeshStandardMaterial()));
  const key: string = material.customProgramCacheKey();
  assert.ok(key.endsWith(ZONE_LIGHT.programKey));
  patchZoneLightMaterial(material);
  assert.equal(material.customProgramCacheKey(), key);
});

void test('the lightmap splices in once, after the bounce light, so its occlusion also falls on the bounce', (): void => {
  const shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> } = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchBounceShader(shader, ZONE_BOUNCE_UNIFORMS);
  patchZoneLightShader(shader);
  assert.equal(shader.fragmentShader.split('uniform sampler2D uZoneLightMap;').length, 2);
  assert.equal(shader.fragmentShader.split('vec3 zoneLightWorld = ').length, 2);
  assert.ok(shader.fragmentShader.indexOf('uZoneLightGains.x') < shader.fragmentShader.indexOf(ZONE_LIGHT.fragmentAnchor));
  assert.ok(shader.fragmentShader.indexOf('uBounceStrength > ') < shader.fragmentShader.indexOf('uZoneLightGains.x'));
  assert.equal(shader.uniforms['uZoneLightMap'], ZONE_LIGHT_UNIFORMS.uZoneLightMap);
});

void test('the arrival eases from nothing to full over half a second with no jump', (): void => {
  assert.equal(zoneLightStrength(0), 0);
  assert.equal(zoneLightStrength(ZONE_LIGHT.arrivalSeconds), 1);
  assert.ok(zoneLightStrength(ZONE_LIGHT.arrivalSeconds / 10) < 0.05);
  assert.ok(Math.abs(zoneLightStrength(ZONE_LIGHT.arrivalSeconds / 2) - 0.5) < 1e-9);
});

void test('a zone with no bake loads nothing and leaves the lightmap off', async (): Promise<void> => {
  const loader: FakeLoader = fakeLoader();
  const bake = createZoneLightBake('meadow', loader, BAKES);
  assert.equal(await bake.ready, false);
  bake.update(10);
  assert.deepEqual(loader.asked, []);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0);
  bake.dispose();
});

void test('a baked zone eases its map in after it arrives and drops it on leaving', async (): Promise<void> => {
  const loader: FakeLoader = fakeLoader();
  const bake = createZoneLightBake('cave', loader, BAKES);
  assert.deepEqual(loader.asked, ['textures/light-bakes/cave.webp']);
  bake.update(1);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0);
  loader.finish();
  assert.equal(await bake.ready, true);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightMap.value, loader.texture);
  assert.deepEqual(ZONE_LIGHT_UNIFORMS.uZoneLightArea.value.toArray(), [0, 0, 1 / 40, 1 / 20]);
  bake.update(2);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0);
  bake.update(2 + ZONE_LIGHT.arrivalSeconds / 2);
  assert.ok(Math.abs(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value - 0.5) < 1e-9);
  bake.update(3);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 1);
  bake.dispose();
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0);
  assert.notEqual(ZONE_LIGHT_UNIFORMS.uZoneLightMap.value, loader.texture);
  assert.equal(loader.disposed, 1);
});

void test('a map that arrives after the hero has left is thrown away', async (): Promise<void> => {
  const loader: FakeLoader = fakeLoader();
  const first = createZoneLightBake('cave', loader, BAKES);
  const next = createZoneLightBake('meadow', fakeLoader(), BAKES);
  first.dispose();
  loader.finish();
  assert.equal(await first.ready, false);
  assert.equal(loader.disposed, 1);
  assert.notEqual(ZONE_LIGHT_UNIFORMS.uZoneLightMap.value, loader.texture);
  next.dispose();
});

void test('withZoneLightSuspended zeroes uZoneLightOn and uSkillLightCount during work and restores them even if work throws', (): void => {
  const saved: number = ZONE_LIGHT_UNIFORMS.uZoneLightOn.value;
  const savedSkills: number = SKILL_LIGHT_UNIFORMS.uSkillLightCount.value;
  ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = 0.75;
  SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = 3;
  try {
    const inside: readonly [number, number] = withZoneLightSuspended((): readonly [number, number] => [ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, SKILL_LIGHT_UNIFORMS.uSkillLightCount.value]);
    assert.deepEqual(inside, [0, 0]);
    assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0.75);
    assert.equal(SKILL_LIGHT_UNIFORMS.uSkillLightCount.value, 3);
    assert.throws((): void => {
      withZoneLightSuspended((): never => {
        assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0);
        assert.equal(SKILL_LIGHT_UNIFORMS.uSkillLightCount.value, 0);
        throw new Error('boom');
      });
    }, /boom/);
    assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightOn.value, 0.75);
    assert.equal(SKILL_LIGHT_UNIFORMS.uSkillLightCount.value, 3);
  } finally {
    ZONE_LIGHT_UNIFORMS.uZoneLightOn.value = saved;
    SKILL_LIGHT_UNIFORMS.uSkillLightCount.value = savedSkills;
  }
});
