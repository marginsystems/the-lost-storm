import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { patchBounceShader } from '../three-kit/bounce-light/three-adapter.ts';
import { createRigGlow } from './ghost-material.ts';
import { MOON_EDGE } from './moon-edge.ts';
import { shadedCopy, shadeFragment, SHADOW_LIGHT } from './shadow-shade.ts';
import { weaponReflection } from './weapon-finish.ts';
import { ZONE_BOUNCE_UNIFORMS } from './zone-bounce.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

void test('metal catches light in hand without changing the template, hiding packed roughness or polishing leather', (): void => {
  const packed: Texture = new Texture();
  const source: MeshStandardMaterial = new MeshStandardMaterial({ metalness: 0.6, map: new Texture(), normalMap: new Texture(), metalnessMap: packed, roughnessMap: packed });
  const first: MeshStandardMaterial = shadedCopy(source, createRigGlow());
  const version: number = packed.version;
  const second: MeshStandardMaterial = shadedCopy(source, createRigGlow());
  const hide: MeshStandardMaterial = shadedCopy(new MeshStandardMaterial(), createRigGlow());
  assert.equal(source.envMapIntensity, 1);
  assert.equal(hide.envMapIntensity, 1);
  assert.ok(first.envMapIntensity > source.envMapIntensity);
  assert.equal(second.envMapIntensity, first.envMapIntensity);
  assert.notEqual(first.customProgramCacheKey(), hide.customProgramCacheKey());
  assert.equal(first.customProgramCacheKey(), second.customProgramCacheKey());
  assert.equal(second.roughnessMap, packed);
  assert.equal(second.metalnessMap, packed);
  assert.equal(packed.version, version);
  assert.equal(packed.anisotropy, 16);
  assert.equal(first.map?.anisotropy, 16);
  assert.equal(first.normalMap?.anisotropy, 16);
});

void test('the glint follows the blade before the dodge veil, probe light and zone occlusion', (): void => {
  const shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> } = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: shadeFragment(ShaderLib.standard.fragmentShader),
    uniforms: {},
  };
  weaponReflection(shader);
  assert.deepEqual(unsafeGlsl(shader.fragmentShader), []);
  patchBounceShader(shader, ZONE_BOUNCE_UNIFORMS);
  patchZoneLightShader(shader);
  assert.ok(shader.vertexShader.includes('vWeaponAxis = position.y'));
  assert.equal(shader.uniforms['uMoonEdge'], MOON_EDGE);
  const fragment: string = shader.fragmentShader;
  const glint: number = fragment.indexOf('reflectedLight.indirectSpecular += sky');
  assert.ok(fragment.indexOf('float honed') > fragment.indexOf('#include <roughnessmap_fragment>'));
  assert.ok(fragment.indexOf('#include <lights_physical_fragment>') > fragment.indexOf('float honed'));
  assert.ok(glint > fragment.indexOf('#include <lights_fragment_end>'));
  assert.ok(fragment.indexOf(SHADOW_LIGHT) > glint);
  assert.ok(fragment.indexOf('uBounceStrength > ') > fragment.indexOf(SHADOW_LIGHT));
  assert.ok(fragment.indexOf('uZoneLightGains.x') > fragment.indexOf('uBounceStrength > '));
});
