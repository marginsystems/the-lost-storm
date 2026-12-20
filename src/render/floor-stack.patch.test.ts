import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FloorCorner, FloorPatch, FloorStack, ShapedFloor } from './floor-stack.ts';
import { createFloorStack, floorPatch, shapedFloor } from './floor-stack.ts';

const SIDE: number = 3;
const CORNERS: FloorCorner[] = Array.from({ length: SIDE * SIDE }, (_: unknown, at: number): FloorCorner => ({ x: at % SIDE, y: 0, z: Math.floor(at / SIDE), nx: 0, ny: 1, nz: 0 }));

function stackOf(blendShade?: number): FloorStack {
  const stack: FloorStack | null = createFloorStack(['mud', 'stone'], ['mud', 'stone'], ['rock'], blendShade);
  if (stack === null) throw new Error('stack');
  return stack;
}

function patchOf(solid: string): FloorPatch {
  return { side: SIDE, corners: CORNERS, shades: CORNERS.map((): number => 0.5), solid, fringes: [null, CORNERS.map((corner: FloorCorner): number => corner.x / 2)], blends: [CORNERS.map((corner: FloorCorner): number => corner.z / 2)] };
}

void test('a patch shares its corners between its quads and winds them as the layered floor does', (): void => {
  const stack: FloorStack = stackOf();
  assert.equal(floorPatch(stack, patchOf('mud')), true);
  assert.equal(floorPatch(stack, patchOf('stone')), true);
  const shaped: ShapedFloor = shapedFloor(stack);
  assert.equal(shaped.positions.length, 2 * SIDE * SIDE * 3);
  assert.equal(shaped.indices.length, 2 * (SIDE - 1) * (SIDE - 1) * 6);
  assert.deepEqual(Array.from(shaped.indices.subarray(0, 6)), [0, 3, 1, 1, 3, 4]);
  assert.equal(Math.min(...shaped.indices.slice(shaped.indices.length / 2)), SIDE * SIDE);
  assert.deepEqual([shaped.solid[0], shaped.solid[SIDE * SIDE]], [0, 1]);
});

void test('a patch carries each slot weight at its own corner and notes only the slots it shows', (): void => {
  const stack: FloorStack = stackOf();
  floorPatch(stack, patchOf('mud'));
  const shaped: ShapedFloor = shapedFloor(stack);
  assert.deepEqual(Array.from(shaped.fringeLow.subarray(8, 12)), [0, 1, 0, 0]);
  assert.deepEqual(Array.from(shaped.blendLow.subarray(6 * 4, 6 * 4 + 4)), [1, 0, 0, 0]);
  assert.deepEqual(shaped.fringeOrder, [1]);
  assert.deepEqual(shaped.blendOrder, [0]);
});

void test('a surface the floor does not hold is refused, and the blend shade is kept', (): void => {
  const stack: FloorStack = stackOf(0.8);
  assert.equal(floorPatch(stack, patchOf('water')), false);
  assert.equal(stack.positions.length, 0);
  assert.equal(shapedFloor(stack).blendShade, 0.8);
  assert.equal(stackOf().blendShade, 1);
});
