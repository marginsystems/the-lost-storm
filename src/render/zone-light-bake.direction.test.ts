import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Texture } from 'three';
import { DataTexture, ShaderLib } from 'three';
import type { LightBakes } from './zone-light-bakes.ts';
import { readLightBakes } from './zone-light-bakes.ts';
import { createZoneLightBake, patchZoneLightShader, ZONE_LIGHT_UNIFORMS } from './zone-light-bake.ts';

const BAKES: LightBakes = {
  zones: {
    lit: { x: 0, z: 0, width: 40, depth: 20, texel: 0.5, fingerprint: 'f', directions: true },
    flat: { x: 0, z: 0, width: 40, depth: 20, texel: 0.5, fingerprint: 'f' },
  },
};

interface PathLoader {
  readonly asked: string[];
  readonly textures: Map<string, DataTexture>;
  readonly finish: Map<string, () => void>;
  disposed: number;
  load(path: string): Promise<Texture>;
}

function pathLoader(): PathLoader {
  const loader: PathLoader = {
    asked: [],
    textures: new Map<string, DataTexture>(),
    finish: new Map<string, () => void>(),
    disposed: 0,
    load(path: string): Promise<Texture> {
      loader.asked.push(path);
      const texture: DataTexture = new DataTexture(new Uint8Array([128, 255, 128, 255]), 1, 1);
      texture.addEventListener('dispose', (): void => {
        loader.disposed += 1;
      });
      loader.textures.set(path, texture);
      return new Promise<Texture>((resolve: (value: Texture) => void): void => {
        loader.finish.set(path, (): void => resolve(texture));
      });
    },
  };
  return loader;
}

function settle(loader: PathLoader, path: string): void {
  const finish: (() => void) | undefined = loader.finish.get(path);
  if (finish === undefined) throw new Error(`nothing asked for ${path}`);
  finish();
}

void test('a zone baked with directions loads its direction map beside its lightmap', (): void => {
  const loader: PathLoader = pathLoader();
  const bake = createZoneLightBake('lit', loader, BAKES);
  assert.deepEqual(loader.asked, ['textures/light-bakes/lit.webp', 'textures/light-bakes/lit-direction.webp']);
  bake.dispose();
});

void test('a zone baked without directions asks for its lightmap only and leaves the lean off', async (): Promise<void> => {
  const loader: PathLoader = pathLoader();
  const bake = createZoneLightBake('flat', loader, BAKES);
  assert.deepEqual(loader.asked, ['textures/light-bakes/flat.webp']);
  settle(loader, 'textures/light-bakes/flat.webp');
  await bake.ready;
  bake.update(5);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value, 0);
  bake.dispose();
});

void test('the lean turns on once both maps are in and both are dropped on leaving', async (): Promise<void> => {
  const loader: PathLoader = pathLoader();
  const bake = createZoneLightBake('lit', loader, BAKES);
  settle(loader, 'textures/light-bakes/lit.webp');
  await bake.ready;
  bake.update(1);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value, 0);
  settle(loader, 'textures/light-bakes/lit-direction.webp');
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
  bake.update(2);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value, 1);
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value, loader.textures.get('textures/light-bakes/lit-direction.webp'));
  bake.dispose();
  assert.equal(ZONE_LIGHT_UNIFORMS.uZoneLightAimOn.value, 0);
  assert.notEqual(ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value, loader.textures.get('textures/light-bakes/lit-direction.webp'));
  assert.equal(loader.disposed, 2);
});

void test('a direction map that arrives after the hero has left is thrown away', async (): Promise<void> => {
  const loader: PathLoader = pathLoader();
  const bake = createZoneLightBake('lit', loader, BAKES);
  bake.dispose();
  settle(loader, 'textures/light-bakes/lit-direction.webp');
  await new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
  assert.equal(loader.disposed, 1);
  assert.notEqual(ZONE_LIGHT_UNIFORMS.uZoneLightAimMap.value, loader.textures.get('textures/light-bakes/lit-direction.webp'));
});

void test('the lean is spliced in once and reads the world normal against the baked direction', (): void => {
  const shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> } = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchZoneLightShader(shader);
  assert.equal(shader.fragmentShader.split('uniform sampler2D uZoneLightAimMap;').length, 2);
  assert.ok(shader.fragmentShader.includes('inverseTransformDirection( normal, viewMatrix )'));
  assert.ok(ShaderLib.physical.fragmentShader.includes('#include <common>'));
  assert.equal(shader.uniforms['uZoneLightAimMap'], ZONE_LIGHT_UNIFORMS.uZoneLightAimMap);
});

void test('a light bake entry reads directions only when it is written', (): void => {
  const read: LightBakes = readLightBakes({ zones: { a: { x: 0, z: 0, width: 1, depth: 1, texel: 0.5, fingerprint: 'f', directions: true }, b: { x: 0, z: 0, width: 1, depth: 1, texel: 0.5, fingerprint: 'f' } } });
  assert.equal(read.zones['a']?.directions, true);
  assert.equal(Object.hasOwn(read.zones['b'] ?? {}, 'directions'), false);
});
