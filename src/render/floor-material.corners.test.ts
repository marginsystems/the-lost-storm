import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import type { FloorLayout } from './floor-material.ts';
import { patchFloorShader } from './floor-material.ts';
import type { FloorCorner, FloorStack, ShapedFloor } from './floor-stack.ts';
import { createFloorStack, floorPatch, floorQuad, shapedFloor } from './floor-stack.ts';

const SIDE: number = 3;
const UVS: readonly number[] = [0, 0, 1, 0, 0, 1, 1, 1];
const SHADES: readonly number[] = [1, 1, 1, 1];

function corner(x: number, z: number): FloorCorner {
  return { x, y: 0, z, nx: 0, ny: 1, nz: 0 };
}

function layout(tiled: boolean): FloorLayout {
  const layer = { tint: '#ffffff', shade: 1, roughness: 1, normalScale: 1, scale: 0.25, glow: null };
  return { layers: [layer, layer], fringes: [1], blends: [0, 1], fringeOrder: [0], blendOrder: [1, 0], wet: 0.35, tiled };
}

void test('the floor hands its layer from corner to pixel like its other values, because Windows draws a flat one through a geometry shader', (): void => {
  for (const tiled of [true, false]) {
    const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
    patchFloorShader(shader, layout(tiled));
    for (const source of [shader.vertexShader, shader.fragmentShader]) {
      assert.ok(source.includes('varying float vFloorSolid;'));
      assert.ok(!/\bflat\b/.test(source));
    }
  }
});

void test('the three corners of every floor triangle carry one layer, so the pixels between them read the same one', (): void => {
  const stack: FloorStack | null = createFloorStack(['mud', 'stone'], ['mud', 'stone'], []);
  if (stack === null) throw new Error('stack');
  assert.ok(floorQuad(stack, [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)], UVS, SHADES, 'mud', [], []));
  assert.ok(floorQuad(stack, [corner(1, 0), corner(2, 0), corner(1, 1), corner(2, 1)], UVS, SHADES, 'stone', [], []));
  const corners: FloorCorner[] = Array.from({ length: SIDE * SIDE }, (_: unknown, at: number): FloorCorner => corner(at % SIDE, 1 + Math.floor(at / SIDE)));
  assert.ok(floorPatch(stack, { side: SIDE, corners, shades: corners.map((): number => 1), solid: 'stone', fringes: [], blends: [] }));
  const floor: ShapedFloor = shapedFloor(stack);
  const layers: number[][] = Array.from({ length: floor.indices.length / 3 }, (_: unknown, at: number): number[] => [...floor.indices.subarray(at * 3, at * 3 + 3)].map((vertex: number): number => floor.solid[vertex] ?? -1));
  assert.deepEqual(new Set(layers.flat()), new Set([0, 1]));
  assert.ok(layers.every((triangle: number[]): boolean => new Set(triangle).size === 1));
});
