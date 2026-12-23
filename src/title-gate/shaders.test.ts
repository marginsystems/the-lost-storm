import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import * as air from './air-shaders.ts';
import * as stone from './shaders.ts';

const FRAGMENT_ONLY: RegExp = /\bgl_FragCoord\b|\bdiscard\b|\bdFdx\b|\bdFdy\b|\bfwidth\b/;

const SOURCES: readonly (readonly [string, string])[] = [...Object.entries(stone), ...Object.entries(air)].flatMap(([name, source]: readonly [string, unknown]): readonly (readonly [string, string])[] => (typeof source === 'string' && /_(VERTEX|FRAGMENT)$/.test(name) ? [[name, source]] : []));

void test('every gate shader stays inside what every graphics driver agrees on', (): void => {
  assert.equal(SOURCES.length, 22);
  SOURCES.forEach(([name, source]: readonly [string, string]): void => assert.deepEqual(unsafeGlsl(source), [], name));
});

void test('a vertex shader never carries code only a fragment shader can run', (): void => {
  SOURCES.filter(([name]: readonly [string, string]): boolean => name.endsWith('_VERTEX')).forEach(([name, source]: readonly [string, string]): void => assert.doesNotMatch(source, FRAGMENT_ONLY, name));
});

void test('every function a gate shader calls is in it', (): void => {
  const own: readonly string[] = ['pack', 'unpack', 'shown', 'project', 'spot', 'noise', 'clouds', 'cell', 'spill', 'gapWidth', 'turned', 'part', 'relief', 'swung', 'hole', 'lit', 'postCell', 'facing', 'flame', 'flicker', 'struck', 'shed', 'misted', 'streamed', 'poured'];
  SOURCES.forEach(([name, source]: readonly [string, string]): void => own.forEach((called: string): void => {
    if (!new RegExp(`\\b${called}\\(`).test(source)) return;
    assert.match(source, new RegExp(`(float|vec2|vec3|vec4) ${called}\\(`), `${name} calls ${called}`);
  }));
});
