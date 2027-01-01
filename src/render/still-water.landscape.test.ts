import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { createFloorMaterial, patchFloorShader } from './floor-material.ts';
import { patchLandscape } from './landscape.ts';
import { layOverLandscape, STILL_LANDSCAPE, STILL_LAY, stillOver } from './still-water.ts';

interface Shader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

const DRY: FloorLayerLook = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
const LAKE: FloorLayerLook = { ...DRY, still: true };

function layout(layers: readonly FloorLayerLook[], tiled: boolean = false): FloorLayout {
  return { layers, fringes: [1], blends: [0], fringeOrder: [0], blendOrder: [0], wet: 0.65, tiled };
}

function physical(): Shader {
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
}

function compiled(plan: FloorLayout): string {
  const shader: Shader = physical();
  const compile: unknown = Reflect.get(createFloorMaterial(plan).material, 'onBeforeCompile');
  assert.ok(typeof compile === 'function');
  Reflect.apply(compile, null, [shader, null]);
  return shader.fragmentShader;
}

void test('salt and rime lie under the water: the lake takes back its colour, its gloss and its level after the landscape and before the light', (): void => {
  const source: string = compiled(layout([DRY, LAKE]));
  const order: readonly number[] = [
    'vec3 stillBed = diffuseColor.rgb;', 'float landCoat =', 'float landLight =', 'float landRim =', 'diffuseColor.rgb = mix( diffuseColor.rgb, stillBed, stillCover );', STILL_LAY, 'float landBounce =', 'outgoingLight += stillMirror * stillCover * rainClear;',
  ].map((part: string): number => source.indexOf(part));
  assert.ok(order.every((at: number): boolean => at >= 0), order.join(' '));
  assert.deepEqual(order.toSorted((a: number, b: number): number => a - b), order);
  assert.equal(source.split(stillOver()).length, 2);
});

void test('every share the water clears is one the landscape reads again when it lays its own light', (): void => {
  const source: string = compiled(layout([DRY, LAKE]));
  const after: string = source.slice(source.indexOf(STILL_LAY));
  for (const share of STILL_LANDSCAPE) assert.match(after, new RegExp(`\\b${share}\\b`), share);
});

void test('a dry floor and a tiled one get none of it', (): void => {
  assert.doesNotMatch(compiled(layout([DRY, DRY])), /still/i);
  assert.doesNotMatch(compiled(layout([DRY, LAKE], true)), /stillBed, stillCover/);
});

void test('a landscape that no longer makes one of the shares is told at once', (): void => {
  const shader: Shader = physical();
  patchFloorShader(shader, layout([DRY, LAKE]));
  assert.throws((): void => { layOverLandscape(shader); }, /no landCoat/);
  patchLandscape(shader, false);
  assert.doesNotThrow((): void => { layOverLandscape(shader); });
});

void test('the lines that lay the water over the landscape are closed and safe', (): void => {
  for (const line of stillOver().split('\n')) assert.equal(line.split('(').length, line.split(')').length, line);
  assert.deepEqual(unsafeGlsl(stillOver()), []);
});
