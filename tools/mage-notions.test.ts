import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector2 } from 'three';
import { Vector3 } from 'three';
import { must } from '../test/support.ts';
import type { ClothPart } from './mage-cloth-shape.ts';
import { bow, emblem, evenly, frill, heart, piping, placedOn, stud } from './mage-notions.ts';
import { sheet, steps, type Cloth, type Spot } from './mage-tailor.ts';

const FRONT: Spot = { at: new Vector3(0.02, 1.1, 0.1), normal: new Vector3(0, 0, 1) };

function places(part: ClothPart, key: 'positions' | 'normals' = 'positions'): readonly Vector3[] {
  return Array.from({ length: part[key].length / 3 }, (_: unknown, index: number): Vector3 => new Vector3().fromArray(part[key], index * 3));
}

function edge(points: readonly number[]): readonly Spot[] {
  return points.map((x: number): Spot => ({ at: new Vector3(x, 1, 0), normal: new Vector3(0, 0, 1) }));
}

void test('a button is a round dome that stands on its cloth', (): void => {
  const button: ClothPart = stud('brass', FRONT, 0.006, 0.004);
  assert.equal(button.material, 'brass');
  for (const at of places(button)) {
    assert.ok(Math.hypot(at.x - FRONT.at.x, at.y - FRONT.at.y) < 0.006 + 1e-9);
    assert.ok(at.z > FRONT.at.z - 1e-9 && at.z < FRONT.at.z + 0.004 + 1e-9);
  }
  assert.ok(Math.abs(Math.max(...places(button).map((at: Vector3): number => at.z)) - FRONT.at.z - 0.004) < 1e-9);
  for (const normal of places(button, 'normals')) assert.ok(normal.z > 0);
});

void test('piping keeps one thickness along its whole path', (): void => {
  const path: readonly Vector3[] = steps(8).map((share: number): Vector3 => new Vector3(share * 0.1, 1, 0));
  for (const at of places(piping('cloth', path, 0.0015))) assert.ok(Math.abs(Math.hypot(at.y - 1, at.z) - 0.0015) < 1e-6);
});

void test('a path is walked in even steps however its corners are spread', (): void => {
  const walked: readonly Spot[] = evenly(edge([0, 0.01, 0.015, 0.09, 0.2]), 20);
  assert.equal(walked.length, 21);
  for (const [index, spot] of walked.entries()) assert.ok(Math.abs(spot.at.x - index * 0.01) < 1e-9, `${index}`);
});

void test('a frill is as wide as asked and lit like the cloth it hangs from, on either side of its edge', (): void => {
  for (const side of [1, -1] as const) {
    const ruffle: Cloth = frill(edge([0, 0.05, 0.2]), side, { width: 0.02, waves: 10, swing: 0.002, lift: 0.001, stand: 0.003 });
    const [first, last] = [must(ruffle.grid[0], 'edge'), must(ruffle.grid.at(-1), 'rim')];
    for (const at of first) assert.ok(Math.abs(at.y - 1) < 1e-9 && Math.abs(at.z - 0.001) < 1e-9);
    for (const at of last) assert.ok(Math.abs(at.y - 1 - side * 0.02) < 1e-9);
    const rises: readonly number[] = last.map((at: Vector3): number => at.z);
    assert.ok(Math.max(...rises) - Math.min(...rises) > 0.0039);
    for (const normal of places(sheet('cloth', ruffle, 5), 'normals')) assert.ok(normal.z > 0.5, `side ${side} is lit from behind`);
  }
});

void test('a tapered frill runs out into its edge at both ends', (): void => {
  const ruffle: Cloth = frill(edge([0, 0.2]), 1, { width: 0.02, waves: 10, swing: 0.002, lift: 0, stand: 0.003, taper: 0.2 });
  const rim: readonly Vector3[] = must(ruffle.grid.at(-1), 'rim');
  for (const end of [must(rim[0], 'start'), must(rim.at(-1), 'end')]) assert.ok(Math.abs(end.y - 1) < 1e-9 && Math.abs(end.z) < 1e-9);
  assert.ok(must(rim[40], 'middle').y > 1.0199);
});

void test('a bow is the same on both sides and its tails hang down', (): void => {
  const at: readonly Vector3[] = places(bow('satin', placedOn({ at: new Vector3(), normal: new Vector3(0, 0, 1) }, new Vector3(0, 1, 0)), { wide: 0.08, tall: 0.03, deep: 0.02, tilt: 0.1, tail: 0.15 }));
  const across: readonly number[] = at.map((point: Vector3): number => point.x);
  assert.ok(Math.abs(Math.max(...across) - 0.08) < 0.002 && Math.abs(Math.min(...across) + 0.08) < 0.002);
  assert.ok(Math.abs(Math.min(...at.map((point: Vector3): number => point.y)) + 0.15) < 0.01);
  for (const point of at) assert.ok(at.some((other: Vector3): boolean => Math.hypot(other.x + point.x, other.y - point.y, other.z - point.z) < 1e-6), point.toArray().join(', '));
});

void test('a heart is even, rounds at the top and comes to a point below', (): void => {
  const outline: readonly Vector2[] = heart().getPoints(24);
  for (const point of outline) assert.ok(outline.some((other: Vector2): boolean => Math.hypot(other.x + point.x, other.y - point.y) < 0.02));
  const lowest: Vector2 = outline.reduce((found: Vector2, point: Vector2): Vector2 => (point.y < found.y ? point : found));
  assert.ok(Math.abs(lowest.x) < 1e-9);
  assert.ok(outline.reduce((found: Vector2, point: Vector2): Vector2 => (Math.abs(point.x) > Math.abs(found.x) ? point : found)).y > 0);
});

void test('a badge lies on its spot, as large as asked and the right way up', (): void => {
  const badge: readonly Vector3[] = places(emblem('cloth', heart(), FRONT, { size: 0.02, deep: 0.003 }));
  const [heights, depths] = [badge.map((at: Vector3): number => at.y), badge.map((at: Vector3): number => at.z)];
  assert.ok(Math.max(...heights) - Math.min(...heights) > 0.018 && Math.max(...heights) - Math.min(...heights) < 0.024);
  assert.ok(Math.max(...depths) - FRONT.at.z > 0.003 && Math.max(...depths) - FRONT.at.z < 0.006);
  const low: Vector3 = badge.reduce((found: Vector3, at: Vector3): Vector3 => (at.y < found.y ? at : found));
  assert.ok(Math.abs(low.x - FRONT.at.x) < 0.001);
});
