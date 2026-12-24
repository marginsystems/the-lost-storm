import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { floorCells, isFloorCell } from '../../sim/nav/layout.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import { caveLidShape } from './cave-lid.ts';

const SCREEN_ENDS: readonly (readonly [number, number])[] = [[-13, -13], [-30, 4], [4, -30], [13, 13], [30, -4], [-4, 30]];
const NUMBERS_PER_QUAD: number = 12;

function covered(zone: ZoneDef): ReadonlySet<string> {
  const cells: Set<string> = new Set<string>();
  const { positions } = drained(caveLidShape(zone));
  for (let at: number = 0; at < positions.length; at += NUMBERS_PER_QUAD) {
    const [left = 0, , top = 0, , , , right = 0] = positions.slice(at, at + NUMBERS_PER_QUAD);
    for (let column: number = left / zone.cellSize; column < right / zone.cellSize; column += 1) cells.add(`${column},${top / zone.cellSize}`);
  }
  return cells;
}

void test('in the deeper levels of the first caves the dark behind the rock reaches past every end of the screen', (): void => {
  for (const id of ['under_hall_2', 'under_hall_3']) {
    const zone: ZoneDef = must(loadContent().zones.get(id), id);
    const dark: ReadonlySet<string> = covered(zone);
    for (const { column, row } of floorCells(zone)) {
      assert.ok(!dark.has(`${column},${row}`), `${id}: the lid lies over the floor at ${column}, ${row}`);
      for (const [x, z] of SCREEN_ENDS) {
        const across: number = column + Math.round(x / zone.cellSize);
        const down: number = row + Math.round(z / zone.cellSize);
        assert.ok(isFloorCell(zone, across, down) || dark.has(`${across},${down}`), `${id}: ${column}, ${row} sees past ${across}, ${down}`);
      }
    }
  }
});
