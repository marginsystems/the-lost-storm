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

function cornersOf(floor: ShapedFloor, layer: number): readonly number[] {
  return CORNERS.map(({ x, z }: FloorCorner): number => floor.solid.findIndex((solid: number, vertex: number): boolean => solid === layer && floor.positions[vertex * 3] === x && floor.positions[vertex * 3 + 2] === z));
}

void test('a patch shares its corners between its quads and winds them as the layered floor does', (): void => {
  const stack: FloorStack = stackOf();
  assert.equal(floorPatch(stack, patchOf('mud')), true);
  assert.equal(floorPatch(stack, patchOf('stone')), true);
  const shaped: ShapedFloor = shapedFloor(stack);
  assert.equal(shaped.positions.length, 2 * SIDE * SIDE * 3);
  assert.equal(shaped.indices.length, 2 * (SIDE - 1) * (SIDE - 1) * 6);
  const wound: readonly string[] = [0, 1, 3, 4].flatMap((a: number): string[] => [`${a} ${a + SIDE} ${a + 1}`, `${a + 1} ${a + SIDE} ${a + SIDE + 1}`]);
  for (const layer of [0, 1]) {
    const corners: readonly number[] = cornersOf(shaped, layer);
    assert.equal(new Set(corners).size, SIDE * SIDE);
    const triangles: readonly string[] = Array.from({ length: shaped.indices.length / 3 }, (_: unknown, at: number): string => Array.from(shaped.indices.subarray(at * 3, at * 3 + 3), (vertex: number): number => corners.indexOf(vertex)).join(' '));
    assert.deepEqual(triangles.filter((triangle: string): boolean => !triangle.includes('-1')).toSorted(), wound.toSorted());
  }
});

void test('a patch carries each slot weight at its own corner and notes only the slots it shows', (): void => {
  const stack: FloorStack = stackOf();
  floorPatch(stack, patchOf('mud'));
  const shaped: ShapedFloor = shapedFloor(stack);
  const corners: readonly number[] = cornersOf(shaped, 0);
  const weights = (values: Float32Array, corner: number): number[] => Array.from(values.subarray((corners[corner] ?? 0) * 4, (corners[corner] ?? 0) * 4 + 4));
  assert.deepEqual(weights(shaped.fringeLow, 2), [0, 1, 0, 0]);
  assert.deepEqual(weights(shaped.blendLow, 6), [1, 0, 0, 0]);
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
