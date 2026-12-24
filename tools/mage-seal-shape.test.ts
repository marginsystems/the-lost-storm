import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { pointAt, type Sheet } from './mage-piping-shape.ts';
import { mended, metRims, openLoops, sealed } from './mage-seal-shape.ts';

const SIDES: number = 12;
const RADIUS: number = 0.1;

type Point = readonly [number, number, number];

function tube(rows: readonly (readonly Point[])[]): Sheet {
  const indices: number[] = [];
  for (let row: number = 0; row + 1 < rows.length; row += 1) {
    for (let side: number = 0; side < SIDES; side += 1) {
      const [near, next] = [row * SIDES + side, row * SIDES + ((side + 1) % SIDES)];
      indices.push(near, next, next + SIDES, near, next + SIDES, near + SIDES);
    }
  }
  return { positions: rows.flat(2), indices };
}

function ring(height: number, radius: number = RADIUS): readonly Point[] {
  return Array.from({ length: SIDES }, (_: unknown, side: number): Point => {
    const turn: number = (side / SIDES) * Math.PI * 2;
    return [Math.sin(turn) * radius, height, Math.cos(turn) * radius];
  });
}

function together(...sheets: readonly Sheet[]): Sheet {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const sheet of sheets) {
    const first: number = positions.length / 3;
    positions.push(...sheet.positions);
    indices.push(...sheet.indices.map((index: number): number => index + first));
  }
  return { positions, indices };
}

function square(corner: number): readonly number[] {
  return [corner, corner + 1, corner + 4, corner, corner + 4, corner + 3];
}

function cracked(slip: number): Sheet {
  const rows: readonly number[] = [0, 1, 2, 3].flatMap((height: number): readonly number[] => [-1, height, 0, 0, height, 0, 1, height, 0]);
  return { positions: [...rows, slip, 1.5, 0], indices: [...[0, 1, 3, 6, 7].flatMap(square), 4, 5, 12, 12, 5, 8, 12, 8, 7] };
}

function halves(gap: number): Sheet {
  return together(tube([ring(0), ring(0.1)]), tube([ring(0.1 + gap), ring(0.2)]));
}

function sizes(sheet: Sheet): readonly number[] {
  return openLoops(sheet).map((loop: readonly number[]): number => loop.length).toSorted((a: number, b: number): number => a - b);
}

void test('a tube is open at its two ends and nowhere else', (): void => {
  assert.deepEqual(sizes(tube([ring(0), ring(0.1), ring(0.2)])), [SIDES, SIDES]);
});

void test('a crack beside a corner that only one side has is filled, and the edge of the cloth stays open', (): void => {
  for (const slip of [0, 0.001, 0.01]) {
    const sheet: Sheet = cracked(slip);
    assert.deepEqual(sizes(sheet), [3, 10]);
    const whole: Sheet = { ...sheet, indices: sealed(sheet) };
    assert.deepEqual(sizes(whole), [10]);
    assert.equal(whole.indices.length, sheet.indices.length + 3);
  }
});

void test('a real opening is never filled', (): void => {
  const sheet: Sheet = tube([ring(0), ring(0.1)]);
  assert.deepEqual(sealed(sheet), sheet.indices);
});

void test('two rims a hair apart are brought together and two rims further apart are left alone', (): void => {
  const near: Sheet = halves(0.0002);
  assert.deepEqual(sizes(near), [SIDES, SIDES, SIDES, SIDES]);
  const whole: Sheet = mended(near);
  assert.deepEqual(sizes(whole), [SIDES, SIDES]);
  for (let index: number = 0; index < near.positions.length / 3; index += 1) assert.ok(pointAt(whole.positions, index).distanceTo(pointAt(near.positions, index)) < 0.00021);
  const far: Sheet = halves(0.002);
  assert.deepEqual(metRims(far), far.positions);
  assert.deepEqual(sizes(mended(far)), [SIDES, SIDES, SIDES, SIDES]);
});

void test('every copy of a corner moves with it, so a seam in the cloth does not split', (): void => {
  const lower: Sheet = tube([ring(0), ring(0.1)]);
  const sheet: Sheet = together(lower, tube([ring(0.1002), ring(0.2)]));
  const copies: Sheet = { positions: [...sheet.positions, ...sheet.positions.slice(SIDES * 3, SIDES * 6)], indices: sheet.indices };
  const moved: readonly number[] = metRims(copies);
  const extra: number = sheet.positions.length / 3;
  for (let side: number = 0; side < SIDES; side += 1) assert.ok(pointAt(moved, SIDES + side).distanceTo(pointAt(moved, extra + side)) < 1e-9);
  assert.ok(must(moved[extra * 3 + 1], 'height') > 0.1);
  assert.ok(pointAt(moved, 0).distanceTo(new Vector3(0, 0, RADIUS)) < 1e-9);
});
