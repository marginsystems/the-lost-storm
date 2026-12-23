import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../sim/rng.ts';
import type { Plane, StoneMesh, Wear } from './cut-stone.ts';
import { faceOf, side, stoneMesh, wornStone } from './cut-stone.ts';
import type { Point } from './round-model.ts';

const HALF: number = 0.5;
const SLACK: number = 0.03;
const MIDDLE: Point = [0, 0, 0];
const WEAR: Wear = { least: 0.02, most: 0.04, lean: 0.01, chips: 2, chipLeast: 0.05, chipMost: 0.1 };

function cube(): readonly Plane[] {
  return [
    side([-1, 0, 0], [-HALF, 0, 0]),
    side([1, 0, 0], [HALF, 0, 0]),
    side([0, -1, 0], [0, -HALF, 0], 'hidden'),
    side([0, 1, 0], [0, HALF, 0]),
    side([0, 0, -1], [0, 0, -HALF]),
    side([0, 0, 1], [0, 0, HALF]),
  ];
}

function pointAt(values: readonly number[], index: number): Point {
  return [values[index * 3] ?? 0, values[index * 3 + 1] ?? 0, values[index * 3 + 2] ?? 0];
}

function dot(a: Point, b: Point): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

void test('a plain block has four corners on every side, and the side no one sees is left out', (): void => {
  const planes: readonly Plane[] = cube();
  for (const plane of planes) assert.equal(faceOf(plane, planes).length, 4);
  const mesh: StoneMesh = stoneMesh(planes);
  assert.equal(mesh.indices.length / 3, 5 * 2);
  assert.equal(mesh.positions.length, mesh.normals.length);
});

void test('a worn block stays about the size it was cut to and is lit from the outside on every face', (): void => {
  const mesh: StoneMesh = stoneMesh(wornStone(cube(), MIDDLE, WEAR, createRng(3)));
  assert.ok(mesh.positions.every((value: number): boolean => Math.abs(value) < HALF + SLACK));
  for (let index: number = 0; index < mesh.normals.length / 3; index += 1) {
    const normal: Point = pointAt(mesh.normals, index);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 0.000001);
    assert.ok(dot(normal, pointAt(mesh.positions, index)) > 0);
  }
});

void test('wear cuts edges and corners away, so a worn block has more faces than a plain one', (): void => {
  const worn: readonly Plane[] = wornStone(cube(), MIDDLE, WEAR, createRng(3));
  assert.equal(worn.filter((plane: Plane): boolean => plane.kind === 'edge').length, 12);
  assert.equal(worn.filter((plane: Plane): boolean => plane.kind === 'chip').length, WEAR.chips);
});
