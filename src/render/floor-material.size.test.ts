import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SurfaceDef } from '../../sim/content/types.ts';
import { fullSizeReads } from '../../test/glsl-loop-support.ts';
import { must } from '../../test/support.ts';
import type { FloorLayerLook, FloorLayout } from './floor-material.ts';
import { FLOOR_SIZE, floorBody, patchFloorShader } from './floor-material.ts';
import { isLava } from './lava-liquid.ts';

const STONE: FloorLayerLook = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
const surfaces: readonly SurfaceDef[] = [...loadContent().surfaces.values()];
const LAVA: FloorLayerLook = { ...STONE, glow: must(surfaces.find((def: SurfaceDef): boolean => isLava(def.glow)), 'lava').glow };
const EMBER: FloorLayerLook = { ...STONE, glow: must(surfaces.find((def: SurfaceDef): boolean => def.glow !== null && !isLava(def.glow)), 'glow').glow };
const WATER: FloorLayerLook = { ...STONE, still: true };

function fragment(third: FloorLayerLook, tiled: boolean): string {
  const plan: FloorLayout = { layers: [STONE, STONE, third], fringes: [1, 2], blends: [0, 2], fringeOrder: [0, 1], blendOrder: [1, 0], wet: 0.4, tiled };
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  patchFloorShader(shader, plan);
  return shader.fragmentShader;
}

void test('no floor reads its surfaces at full size on Windows, where a loop that can end early loses the size a texture is seen at', (): void => {
  for (const third of [STONE, LAVA, EMBER, WATER]) for (const tiled of [false, true]) assert.deepEqual(fullSizeReads(fragment(third, tiled)), []);
});

void test('every read of the floor names the size of its texture, and none leaves it to the chip', (): void => {
  for (const third of [STONE, EMBER]) {
    const source: string = fragment(third, false);
    assert.ok(source.includes('textureLod( uFloorColour,') && source.includes('textureLod( uFloorDetail,'));
    assert.doesNotMatch(source, /texture(?:2D)?\( (?:uFloorColour|uFloorDetail|map)\b/);
  }
});

void test('the size is measured before the first loop, where every pixel still has its neighbours', (): void => {
  const body: string = floorBody({ layers: [STONE], fringes: [0], blends: [], fringeOrder: [0], blendOrder: [], wet: 0, tiled: false });
  assert.ok(body.indexOf('floorSpan = 0.5 * log2(') < body.indexOf('for ( int step'));
});

function spanOf(across: readonly [number, number], down: readonly [number, number]): number {
  const area: number = Math.abs(across[0] * down[1] - across[1] * down[0]);
  const longest: number = Math.max(across[0] ** 2 + across[1] ** 2, down[0] ** 2 + down[1] ** 2);
  return 0.5 * Math.log2(Math.max(area, longest * FLOOR_SIZE.stretch, FLOOR_SIZE.least));
}

void test('ground seen from the camera is read between its short and its long side, and a steep bank close to its long side', (): void => {
  const metres: number = 1 / 58;
  const slant: number = 1.28;
  const flat: number = spanOf([metres, 0], [0, metres * slant]);
  assert.ok(flat > Math.log2(metres) && flat < Math.log2(metres * slant));
  const turned: number = spanOf([metres * Math.SQRT1_2, metres * Math.SQRT1_2], [-metres * slant * Math.SQRT1_2, metres * slant * Math.SQRT1_2]);
  assert.ok(Math.abs(turned - flat) < 1e-9);
  const bank: number = spanOf([metres, 0], [0, metres * 9]);
  assert.ok(Math.log2(metres * 9) - bank < 0.4);
});
