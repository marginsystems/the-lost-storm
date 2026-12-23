import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { OutlinePoint } from './cave-wall-outline.ts';
import { caveOutlines } from './cave-wall-outline.ts';
import type { WallBatch } from './cave-walls.ts';
import { CAVE_WALLS, caveWallBatches, hideLimit } from './cave-walls.ts';

const zone: ZoneDef = must(loadContent().zones.get('under_hall'), 'under_hall');
const look: CaveWallLook = must(caveWallLook(zone), 'cave walls');
const batches: readonly WallBatch[] = drained(caveWallBatches(zone, look));

function onFloor(x: number, z: number): boolean {
  return isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
}

void test('every outline runs around the floor with its outward side off the floor', (): void => {
  const outlines: OutlinePoint[][] = drained(caveOutlines(zone));
  assert.ok(outlines.length > 0);
  let astray: number = 0;
  let total: number = 0;
  for (const outline of outlines) {
    for (const point of outline) {
      total += 1;
      if (onFloor(point.x + point.outX * 0.9, point.z + point.outZ * 0.9)) astray += 1;
    }
  }
  assert.ok(astray / total < 0.02, `${astray} of ${total} points look back onto the floor`);
});

void test('a wall is only as tall as the rock behind it is deep, so it never hides a path', (): void => {
  const size: number = zone.cellSize;
  let checked: number = 0;
  for (let row: number = 1; row < zone.tiles.length; row += 3) {
    for (let column: number = 1; column < (zone.tiles[0]?.length ?? 0); column += 3) {
      const x: number = (column + 0.5) * size;
      const z: number = (row + 0.5) * size;
      if (onFloor(x, z)) continue;
      const limit: number = hideLimit(zone, look, x, z);
      if (limit === Number.POSITIVE_INFINITY) continue;
      checked += 1;
      const clear: number = limit - look.low;
      const depth: number = clear > 0 ? CAVE_WALLS.hideClear + clear / CAVE_WALLS.hide - 0.01 : 0;
      for (let reach: number = 0; reach < depth; reach += 0.5) assert.ok(!onFloor(x - reach * Math.SQRT1_2, z - reach * Math.SQRT1_2), `${x}, ${z}`);
    }
  }
  assert.ok(checked > 100);
});

void test('the rock footing reaches back past every corner of the floor, so nothing dark opens between them', (): void => {
  const size: number = zone.cellSize;
  const inward: number = Math.max(...CAVE_WALLS.footing.map((row: { readonly inward: number }): number => row.inward));
  const points: readonly OutlinePoint[] = drained(caveOutlines(zone)).flat();
  let checked: number = 0;
  for (let row: number = 0; row < zone.tiles.length; row += 2) {
    for (let column: number = 0; column < (zone.tiles[0]?.length ?? 0); column += 2) {
      const x: number = column * size;
      const z: number = row * size;
      const corners: readonly boolean[] = [onFloor(x + 0.1, z + 0.1), onFloor(x - 0.1, z + 0.1), onFloor(x + 0.1, z - 0.1), onFloor(x - 0.1, z - 0.1)];
      if (corners.every((floor: boolean): boolean => floor) || !corners.includes(true)) continue;
      checked += 1;
      let nearest: number = Number.POSITIVE_INFINITY;
      let behind: number = 0;
      for (const point of points) {
        const reach: number = Math.hypot(point.x - x, point.z - z);
        if (reach >= nearest) continue;
        nearest = reach;
        behind = (point.x - x) * point.outX + (point.z - z) * point.outZ;
      }
      assert.ok(behind < inward - 0.5, `${x}, ${z} lies ${behind} in front of the rock`);
    }
  }
  assert.ok(checked > 200);
});

void test('walls are split into tiles that can be left out of a frame and carry whole triangles', (): void => {
  assert.ok(batches.length > 40);
  for (const batch of batches) {
    const count: number = batch.positions.length / 3;
    assert.equal(batch.normals.length, count * 3);
    assert.equal(batch.colors.length, count * 3);
    assert.equal(batch.indices.length % 3, 0);
    assert.ok(batch.indices.every((index: number): boolean => index < count));
    assert.ok(batch.positions.every((value: number): boolean => Number.isFinite(value)));
  }
});

void test('a zone with no wall look keeps its old edge', (): void => {
  const hall: ZoneDef = must(loadContent().zones.get('hall_of_time'), 'hall_of_time');
  assert.equal(caveWallLook(hall), null);
});
