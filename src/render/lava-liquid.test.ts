import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SurfaceDef } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { floorProgramKey, patchFloorShader } from './floor-material.ts';
import { isLava, LAVA_STEP_SLOTS, lavaHelpers, pressLava } from './lava-liquid.ts';

const surfaces: ReadonlyMap<string, SurfaceDef> = loadContent().surfaces;

function layer(id: string): FloorLayerLook {
  const def: SurfaceDef = must(surfaces.get(id), id);
  return { tint: def.tint, shade: 1, roughness: 1, normalScale: 1, scale: 1 / def.metres, glow: def.glow };
}

function layout(ids: readonly string[]): FloorLayout {
  return { layers: ids.map(layer), fringes: [0], blends: ids.map((_: string, at: number): number => at), fringeOrder: [0], blendOrder: ids.map((_: string, at: number): number => at), wet: 0.1, tiled: false };
}

function fragment(plan: FloorLayout): string {
  const shader: { vertexShader: string; fragmentShader: string } = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  patchFloorShader(shader, plan);
  return shader.fragmentShader;
}

function taps(source: string): number {
  return source.split(/texture(?:Grad|Lod)\(/).length;
}

void test('all the lava on a floor is one liquid, drawn once after every layer has been laid', (): void => {
  const source: string = fragment(layout(['basalt', 'cooled_crust', 'lava', 'vent_ground', 'molten']));
  assert.deepEqual(unsafeGlsl(source), []);
  assert.equal(source.split('lavaPass( vGroundXZ').length, 2);
  assert.ok(source.indexOf('FloorLayer floorBlend') < source.indexOf('lavaPass( vGroundXZ'));
  assert.doesNotMatch(source, /void floorGlow\d/);
});

void test('a floor with no lava pays nothing for it', (): void => {
  const plain: FloorLayout = layout(['basalt', 'poison_swamp']);
  assert.doesNotMatch(fragment(plain), /lava|Lava/);
  assert.notEqual(floorProgramKey(plain), floorProgramKey(layout(['basalt', 'lava'])));
});

void test('the small tier reads fewer textures than the full one and both are safe', (): void => {
  for (const tier of ['desktop', 'mobile'] as const) assert.doesNotMatch(lavaHelpers(tier), /[$`]|undefined|NaN/);
  assert.deepEqual(unsafeGlsl(lavaHelpers('desktop')), []);
  assert.deepEqual(unsafeGlsl(lavaHelpers('mobile')), []);
  assert.ok(taps(lavaHelpers('mobile')) < taps(lavaHelpers('desktop')));
});

void test('footsteps fill the ring in turn and the oldest makes way', (): void => {
  for (let step: number = 0; step <= LAVA_STEP_SLOTS.length; step += 1) pressLava(step, 0, step, 1);
  assert.deepEqual(LAVA_STEP_SLOTS.map((slot): number => slot.x).toSorted((a: number, b: number): number => a - b), Array.from({ length: LAVA_STEP_SLOTS.length }, (_: unknown, at: number): number => at + 1));
});

void test('every tier reads every footstep the ring can hold', (): void => {
  for (const tier of ['desktop', 'mobile'] as const) assert.ok(lavaHelpers(tier).includes(`index < ${LAVA_STEP_SLOTS.length};`), tier);
});

void test('a glow by tint is not lava', (): void => {
  assert.equal(isLava(null), false);
  assert.equal(isLava(layer('poison_swamp').glow), false);
  assert.equal(isLava(layer('cooled_crust').glow), true);
});
