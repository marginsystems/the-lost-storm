import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { IUniform } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { GRAIN, patchLandscape } from './landscape.ts';

interface Patched {
  fragmentShader: string;
  readonly uniforms: Record<string, IUniform>;
}

function patched(prop: boolean): string {
  const shader: Patched = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchLandscape(shader, prop);
  return shader.fragmentShader;
}

function noiseReads(source: string): readonly string[] {
  return source.split('\n').filter((line: string): boolean => /(prop|ground)Noise\(/.test(line));
}

void test('the turn of a face never moves the place its grain is read from, so no contour lines grow across a facet', (): void => {
  for (const prop of [true, false]) {
    const source: string = patched(prop);
    assert.doesNotMatch(source, /vec2 \w+ = mix\([^;]*[nN]ormal/);
    for (const line of noiseReads(source)) assert.doesNotMatch(line, /Noise\([^)]*(landFlat|[nN]ormal)/, line);
  }
});

void test('a slope blends the grain of a wall with the grain of a floor after reading each at its own place', (): void => {
  const source: string = patched(true);
  assert.match(source, /landGrain = mix\(landWallGrain, landFlatGrain, landFlat\);/);
  assert.match(source, /landFlatGrain = landFlat > 0\. \? propNoise\(landPlane \*/);
  assert.match(source, /landWallGrain = landFlat < 1\. \? propNoise\(vec2\(landUv\.x \*/);
  assert.ok(GRAIN.flatFrom < GRAIN.flatTo);
});

void test('the grain is read only where the relief is drawn', (): void => {
  const source: string = patched(true);
  assert.ok(source.indexOf('if (uRelief >= 1.) {') < source.indexOf('float landWallGrain'));
  assert.deepEqual(unsafeGlsl(source.slice(source.indexOf('vec3 landPoint'), source.indexOf('float landDetail'))), []);
});
