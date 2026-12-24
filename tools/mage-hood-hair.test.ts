import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { radians, type Soup } from './mage-cloth-shape.ts';
import { aimAt, HOOD_HEAD } from './mage-hood-fit.ts';
import { hairUnder, locksOf, shortened, UNDER_HOOD, type HairSheet, type HoodHair } from './mage-hood-hair.ts';

const WALL: number = 0.1;

function ball(radius: number): Soup {
  const at = (turn: number, lift: number): readonly number[] => [Math.sin(radians(turn)) * Math.cos(radians(lift)) * radius, HOOD_HEAD.middle + Math.sin(radians(lift)) * radius, HOOD_HEAD.back + Math.cos(radians(turn)) * Math.cos(radians(lift)) * radius];
  const corners: number[] = [];
  for (let turn: number = 0; turn < 360; turn += 6) for (let lift: number = -90; lift < 90; lift += 6) corners.push(...at(turn, lift), ...at(turn + 6, lift), ...at(turn + 6, lift + 6), ...at(turn, lift), ...at(turn + 6, lift + 6), ...at(turn, lift + 6));
  return { corners: Float64Array.from(corners) };
}

function strand(x: number, z: number, from: number, to: number, rows: number = 12): HairSheet {
  const points: Vector3[] = [];
  const indices: number[] = [];
  for (let row: number = 0; row <= rows; row += 1) {
    const height: number = from + ((to - from) * row) / rows;
    points.push(new Vector3(x, height, z), new Vector3(x + 0.006, height, z));
    if (row < rows) indices.push(row * 2, row * 2 + 1, row * 2 + 3, row * 2, row * 2 + 3, row * 2 + 2);
  }
  return { points, indices };
}

function together(...sheets: readonly HairSheet[]): HairSheet {
  const points: Vector3[] = [];
  const indices: number[] = [];
  for (const sheet of sheets) {
    for (const index of sheet.indices) indices.push(points.length + index);
    points.push(...sheet.points);
  }
  return { points, indices };
}

const FRINGE: HairSheet = strand(0.02, 0.05, 1.45, 1.36);
const CHEEK: HairSheet = strand(0.075, 0.03, 1.46, 1.26);
const LONG: HairSheet = strand(0.1, -0.05, 1.46, 0.9, 40);
const NAPE: HairSheet = strand(0.02, -0.12, 1.45, 1.34);

void test('locks are told apart, and a seam does not split one', (): void => {
  const seam: HairSheet = { points: [new Vector3(0, 1.4, 0), new Vector3(0.01, 1.4, 0), new Vector3(0, 1.41, 0), new Vector3(0, 1.4, 0), new Vector3(0, 1.41, 0), new Vector3(-0.01, 1.41, 0)], indices: [0, 1, 2, 3, 4, 5] };
  assert.equal(new Set<number>(locksOf(seam)).size, 1);
  const two: readonly number[] = locksOf(together(FRINGE, CHEEK));
  assert.equal(new Set<number>(two).size, 2);
  assert.equal(new Set<number>(two.slice(0, FRINGE.points.length)).size, 1);
});

void test('a lock that hangs below the turn of the cloth is shortened to end above it, tip and all', (): void => {
  const { from, floor } = UNDER_HOOD.locks;
  assert.ok(Math.abs(shortened(1.26, 1.26) - floor) < 1e-12);
  assert.equal(shortened(from, 1.26), from);
  assert.equal(shortened(1.36, 1.35), 1.36);
  const middle: number = shortened(1.33, 1.26);
  assert.ok(middle > floor && middle < from && middle > 1.33);
});

void test('everything left under a hood is inside its walls, above the turn, and the long hair and the back of her head are left out', (): void => {
  const hair: HairSheet = together(FRINGE, CHEEK, LONG, NAPE);
  const { kept, places, indices }: HoodHair = hairUnder(hair, [ball(WALL), ball(WALL + 0.02)]);
  assert.equal(places.length, kept.length);
  assert.ok(indices.every((index: number): boolean => index < kept.length));
  const first: number = FRINGE.points.length + CHEEK.points.length;
  assert.ok(kept.filter((corner: number): boolean => corner < first).length === first);
  const cap: readonly number[] = kept.filter((corner: number): boolean => corner >= first && corner < first + LONG.points.length);
  assert.ok(cap.length > 0 && cap.length < LONG.points.length / 3, `${cap.length}`);
  assert.ok(kept.every((corner: number): boolean => corner < first + LONG.points.length));
  for (const [index, place] of places.entries()) {
    assert.ok(aimAt(place).far < WALL - UNDER_HOOD.gap.snug + 1e-4, `${index}: ${aimAt(place).far}`);
    assert.ok(place.y >= UNDER_HOOD.locks.floor - 0.004, `${index}: ${place.y}`);
  }
});

void test('a fringe with room around it stays exactly where it was', (): void => {
  const { kept, places }: HoodHair = hairUnder(FRINGE, [ball(WALL + 0.03)]);
  for (const [index, corner] of kept.entries()) assert.ok(must(places[index], 'place').distanceTo(must(FRINGE.points[corner], 'point')) < 1e-12);
});

void test('a face that points at no corner is refused', (): void => {
  assert.throws((): unknown => hairUnder({ points: FRINGE.points, indices: [0, 1, 900] }, [ball(WALL)]), /No hair at corner 900/);
});
