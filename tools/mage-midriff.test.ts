import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { radians, type Soup } from './mage-cloth-shape.ts';
import { MIDRIFF, midriffOf, type Midriff, type MidriffRow } from './mage-midriff.ts';
import { openEdges, pointAt, type Sheet } from './mage-piping-shape.ts';

const COLUMNS: number = 96;
const BUST = { radius: 0.13, low: 1.085, high: 1.2, wave: 0.008 } as const;
const WAIST = { radius: 0.11, low: 0.96, high: 1.07 } as const;
const BODY: Sheet = tube(BUST.radius, (turn: number): number => BUST.low + BUST.wave * Math.cos(turn * 3), BUST.high);
const STOMACH: Soup = soupFrom(tube(WAIST.radius, (): number => WAIST.low, WAIST.high));
const MADE: Midriff = midriffOf(BODY, STOMACH);
const WHOLE: Sheet = { positions: [...BODY.positions, ...MADE.positions], indices: [...BODY.indices, ...MADE.indices] };

function tube(radius: number, lowAt: (turn: number) => number, high: number): Sheet {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let column: number = 0; column <= COLUMNS; column += 1) {
    const turn: number = radians(((column % COLUMNS) * 360) / COLUMNS);
    const [x, z]: readonly [number, number] = [Math.sin(turn) * radius, MIDRIFF.middle + Math.cos(turn) * radius];
    positions.push(x, lowAt(turn), z, x, high, z);
    if (column < COLUMNS) indices.push(column * 2, column * 2 + 2, column * 2 + 3, column * 2, column * 2 + 3, column * 2 + 1);
  }
  return { positions, indices };
}

function soupFrom({ positions, indices }: Sheet): Soup {
  return { corners: Float64Array.from(indices.flatMap((corner: number): readonly number[] => pointAt(positions, corner).toArray())) };
}

function outwardAt(at: Vector3): Vector3 {
  return new Vector3(at.x, 0, at.z - MIDRIFF.middle).normalize();
}

function lowEdge(sheet: Sheet): readonly Vector3[] {
  return openEdges(sheet).flat().map((corner: number): Vector3 => pointAt(sheet.positions, corner)).filter((at: Vector3): boolean => at.y < MIDRIFF.under);
}

void test('her skin goes on without a gap, and the only edge left open below is the last row', (): void => {
  assert.ok(lowEdge(BODY).every((at: Vector3): boolean => at.y > 1.07));
  const left: readonly Vector3[] = lowEdge(WHOLE);
  assert.equal(left.length, COLUMNS * 2);
  for (const at of left) assert.ok(Math.abs(at.y - must(MIDRIFF.rows.at(-1), 'last row').height) < 1e-9, `${at.y}`);
});

void test('every row lies a hair inside the skin the cropped tops bring, so it never shows through', (): void => {
  for (const [index, corner] of MADE.from.entries()) {
    const at: Vector3 = pointAt(MADE.positions, index);
    const row: MidriffRow = must(MIDRIFF.rows[index % MIDRIFF.rows.length], 'row');
    assert.equal(at.y, row.height);
    const deep: number = WAIST.radius - Math.hypot(at.x, at.z - MIDRIFF.middle);
    assert.ok(deep > row.inside - 1e-9 && deep < row.inside + 1e-4, `${deep} at ${row.height}`);
    assert.ok(outwardAt(at).distanceTo(outwardAt(pointAt(BODY.positions, corner))) < 1e-6);
  }
});

void test('the new skin faces out of her body, in its faces and in its light', (): void => {
  for (let slot: number = 0; slot < MADE.indices.length; slot += 3) {
    const [a, b, c]: readonly Vector3[] = MADE.indices.slice(slot, slot + 3).map((corner: number): Vector3 => pointAt(WHOLE.positions, corner));
    const [first, second, third]: readonly [Vector3, Vector3, Vector3] = [must(a, 'a'), must(b, 'b'), must(c, 'c')];
    assert.ok(second.clone().sub(first).cross(third.clone().sub(first)).dot(outwardAt(first)) > 0, `face ${slot / 3}`);
  }
  for (const index of MADE.from.keys()) {
    const light: Vector3 = pointAt(MADE.normals, index);
    assert.ok(Math.abs(light.length() - 1) < 1e-9 && light.dot(outwardAt(pointAt(MADE.positions, index))) > 0.7, light.toArray().join(', '));
  }
});

void test('both corners of a seam in her skin get a column of their own at the same place', (): void => {
  const columnOf = (corner: number): readonly number[] => MADE.from.flatMap((from: number, index: number): readonly number[] => (from === corner ? [index] : []));
  assert.equal(new Set<number>(MADE.from).size, COLUMNS + 1);
  const [start, end]: readonly [readonly number[], readonly number[]] = [columnOf(0), columnOf(COLUMNS * 2)];
  assert.equal(start.length, MIDRIFF.rows.length);
  for (const [row, index] of start.entries()) {
    const other: number = must(end[row], 'other');
    assert.notEqual(index, other);
    assert.ok(pointAt(MADE.positions, index).distanceTo(pointAt(MADE.positions, other)) < 1e-9);
    assert.ok(pointAt(MADE.normals, index).distanceTo(pointAt(MADE.normals, other)) < 1e-9);
    assert.equal(MADE.down[index], (row + 1) / MIDRIFF.rows.length);
  }
});

void test('a body that already has its midriff, or has no edge there, is refused', (): void => {
  assert.throws((): unknown => midriffOf(WHOLE, STOMACH), /already goes on under 1\.054/);
  assert.throws((): unknown => midriffOf(tube(BUST.radius, (): number => 1.12, BUST.high), STOMACH), /no open edge under 1\.1/);
  assert.throws((): unknown => midriffOf(BODY, soupFrom(tube(WAIST.radius, (): number => 1.01, WAIST.high))), /No stomach at height 1 /);
});
