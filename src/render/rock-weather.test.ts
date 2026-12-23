import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, MeshStandardMaterial, ShaderLib } from 'three';
import type { IUniform, Texture } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { patchPropShader } from './prop-surface.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchRock, ROCK_FINE, ROCK_HEAD, ROCK_SURFACE, setRockFine, weatheredRock } from './rock-weather.ts';

const noise: Texture = new DataTexture(new Uint8Array(4), 1, 1);

function stone(): ShaderSource {
  const shader: ShaderSource = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 2.6, wet: 0.6, ground: 0 });
  return shader;
}

void test('a weathered rock is drawn on top of the stone every prop shares, after its own bumps and before the light', (): void => {
  const shader: ShaderSource = stone();
  const uniform: IUniform<Texture> = { value: noise };
  patchRock(shader, uniform, 3);
  assert.equal(shader.uniforms['uRockNoise'], uniform);
  const at: number = shader.fragmentShader.indexOf('float rockMoss =');
  assert.ok(at > shader.fragmentShader.indexOf('vec3 propWorldNormal ='));
  assert.ok(at < shader.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  for (const needed of ['vec3 propW =', 'float propTop =', 'float propAbove =', 'float propPuddle =']) assert.ok(shader.fragmentShader.indexOf(needed) >= 0 && shader.fragmentShader.indexOf(needed) < at, needed);
  assert.doesNotMatch(ROCK_HEAD + ROCK_SURFACE, /\$/);
});

void test('a weathered rock keeps what was done to its material before and gets a program of its own', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  material.customProgramCacheKey = (): string => 'stone';
  assert.equal(weatheredRock(material, noise, true, 3).customProgramCacheKey(), 'stone|rock');
  assert.ok(material.defines !== undefined && ROCK_FINE in material.defines);
});

void test('the finer cracks go away with the detail setting, and an unchanged setting compiles nothing', (): void => {
  const material: MeshStandardMaterial = weatheredRock(new MeshStandardMaterial(), noise, true, 3);
  const before: number = material.version;
  setRockFine(material, true);
  assert.equal(material.version, before);
  setRockFine(material, false);
  assert.ok(material.version > before);
  assert.ok(material.defines !== undefined && !(ROCK_FINE in material.defines) && 'STANDARD' in material.defines);
});

void test('the rock of the shore weathers and the cut stone of its ruins does not', (): void => {
  const content: Content = loadContent();
  assert.equal(content.surfaces.get('shore_rock')?.weathered, true);
  assert.deepEqual([...content.surfaces.values()].filter((def): boolean => def.weathered === true).map((def): string => def.id), ['shore_rock']);
});
