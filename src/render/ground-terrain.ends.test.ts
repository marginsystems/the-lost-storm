import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell, zoneColumns, zoneRows } from '../../sim/nav/layout.ts';
import { shownTiles, terrainReach } from './ground-terrain.ts';

const SCREEN_ENDS: readonly { readonly x: number; readonly z: number }[] = [
  { x: -13, z: -13 },
  { x: -30, z: 4 },
  { x: 4, z: -30 },
];

const VIEW = { stride: 3, most: 0.04 } as const;

void test('in the wide raised zones the ground reaches past the screen from almost every spot, with no gap between two areas', (): void => {
  const zones: ReadonlyMap<string, ZoneDef> = loadContent().zones;
  for (const id of ['under_hall_2', 'lava_depths', 'still_reach_2', 'mended_ways', 'storm_rim']) {
    const zone: ZoneDef | undefined = zones.get(id);
    assert.ok(zone !== undefined, id);
    const columns: number = zoneColumns(zone);
    const rows: number = zoneRows(zone);
    const shown: Uint8Array = shownTiles(zone, terrainReach(zone));
    const bare = (column: number, row: number): boolean => column >= 0 && row >= 0 && column < columns && row < rows && shown[row * columns + column] !== 1;
    let spots: number = 0;
    let gaps: number = 0;
    for (let row: number = 0; row < rows; row += VIEW.stride) {
      for (let column: number = 0; column < columns; column += VIEW.stride) {
        if (!isFloorCell(zone, column, row)) continue;
        spots += 1;
        if (SCREEN_ENDS.some((end: { readonly x: number; readonly z: number }): boolean => bare(column + Math.round(end.x / zone.cellSize), row + Math.round(end.z / zone.cellSize)))) gaps += 1;
      }
    }
    assert.ok(spots > 0, id);
    assert.ok(gaps / spots <= VIEW.most, `${id}: ${gaps} of ${spots} spots see a gap`);
  }
});
