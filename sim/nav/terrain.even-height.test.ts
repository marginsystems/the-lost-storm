import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { ZoneDef } from '../content/types.ts';
import { isFloorCell } from './layout.ts';
import type { TerrainCell } from './terrain.ts';
import { floorAt, heightAt, rampAt, terrainCell, tileHeight } from './terrain.ts';

const LOOK = { stride: 1.13, outside: 4 } as const;

void test('the height and the floor at a point are those of the tile the rough edge puts it on, in every zone and past its walls', (): void => {
  for (const zone of loadContent().zones.values()) {
    const wide: number = (zone.tiles[0]?.length ?? 0) * zone.cellSize;
    const deep: number = zone.tiles.length * zone.cellSize;
    for (let z: number = -LOOK.outside; z < deep + LOOK.outside; z += LOOK.stride) {
      for (let x: number = -LOOK.outside; x < wide + LOOK.outside; x += LOOK.stride) {
        const cell: TerrainCell = terrainCell(zone, x, z);
        if (heightAt(zone, x, z) !== tileHeight(zone, cell.column, cell.row, x, z)) assert.fail(`${zone.id} height at ${x}, ${z}`);
        if (floorAt(zone, x, z) !== isFloorCell(zone, cell.column, cell.row)) assert.fail(`${zone.id} floor at ${x}, ${z}`);
      }
    }
  }
});

void test('no zone in the game is too rough for the even ground lookup', (): void => {
  const rough: ZoneDef[] = [...loadContent().zones.values()].filter((zone: ZoneDef): boolean => zone.terrain !== null && zone.terrain.rough !== null);
  assert.ok(rough.length > 0);
  for (const zone of rough) assert.ok((zone.terrain?.rough?.reach ?? 0) < zone.cellSize, zone.id);
});

void test('a point on a ramp or on a calm tile stays on its own tile in every rough zone', (): void => {
  let ramps: number = 0;
  let calm: number = 0;
  for (const zone of loadContent().zones.values()) {
    const quiet: readonly string[] | undefined = zone.terrain?.rough?.calm;
    if (quiet === undefined) continue;
    for (let z: number = LOOK.stride; z < zone.tiles.length * zone.cellSize; z += LOOK.stride) {
      for (let x: number = LOOK.stride; x < (zone.tiles[0]?.length ?? 0) * zone.cellSize; x += LOOK.stride) {
        const own: TerrainCell = { column: Math.floor(x / zone.cellSize), row: Math.floor(z / zone.cellSize) };
        const onRamp: boolean = rampAt(zone, own.column, own.row);
        const onCalm: boolean = quiet.includes(zone.tiles[own.row]?.charAt(own.column) ?? '');
        if (!onRamp && !onCalm) continue;
        if (onRamp) ramps += 1;
        if (onCalm) calm += 1;
        assert.deepEqual(terrainCell(zone, x, z), own, `${zone.id} at ${x}, ${z}`);
      }
    }
  }
  assert.ok(ramps > 0 && calm > 0);
});
