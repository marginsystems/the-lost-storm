import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZonePoint } from '../content/zone-types.ts';
import { createRng } from '../rng.ts';
import { composeFloor } from './descent-compose.ts';
import { PATH } from './descent-path.ts';
import { wearTrail } from './descent-trail.ts';

function checkTrails(host: string, expected: readonly string[]): void {
  const surfaces = new Set<string>();
  for (const count of [2, 3]) {
    for (let seed = 1; seed <= 32; seed += 1) {
      const { tiles, floor, floors, playerStart, stair } = composeFloor(host, [], createRng(seed), count, PATH);
      const width: number = tiles[0]?.length ?? 0;
      const cell = ({ x, z }: ZonePoint): number => Math.floor(z / PATH.cell) * width + Math.floor(x / PATH.cell);
      const tile = (index: number): string | undefined => tiles[Math.floor(index / width)]?.[index % width];
      const road = new Set<number>([cell(playerStart)]);
      for (const index of road) {
        assert.equal(tile(index), 'r');
        for (const next of [index - 1, index + 1, index - width, index + width]) {
          assert.notEqual(tile(next), ' ', `exposed trail on seed ${seed}`);
          if (tile(next) === 'r') road.add(next);
        }
      }
      for (const { left, right, cut } of floor.forks) {
        for (const x of [left, right]) assert.ok(road.has(cell({ x, z: cut })), `gate on seed ${seed}`);
      }
      assert.ok(road.has(cell({ x: floor.middle, z: floor.arena })), `arena on seed ${seed}`);
      assert.ok(road.has(cell(stair)), `stair on seed ${seed}`);
      surfaces.add(floors['r'] ?? '');
    }
  }
  assert.deepEqual(surfaces, new Set(expected));
}

void test('the worn routes connect every gate, arena and stair without running up to a drop', (): void => {
  checkTrails('under_hall_3', ['pale_flagstone', 'hall_dust']);
  checkTrails('still_reach_3', ['cave_pebbles', 'flagstone']);
  checkTrails('storm_eye', ['pale_flagstone', 'basalt_causeway']);
});

void test('wear around a court island preserves the hole and the far side of the court', (): void => {
  const rows = Array.from({ length: 13 }, (_: unknown, row: number): string[] =>
    (row >= 4 && row <= 8 ? 'cccc     cccc' : 'ccccccccccccc').split(''));
  const shape = (): string[] => rows.map((line: string[]): string => line.join('').replace(/[^ ]/gu, '.'));
  const before = shape();
  wearTrail(rows, [], [{ x: 6, z: 6, island: true, side: 1 }], { x: 6, z: 1 }, 1);
  assert.deepEqual(shape(), before);
  const middle = rows[6];
  assert.ok(middle);
  assert.equal(middle[2], 'r');
  assert.equal(middle[10], 'c');
});
