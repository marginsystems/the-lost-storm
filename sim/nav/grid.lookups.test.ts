import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { buildDescent } from '../world/descent-path.ts';
import type { NavGrid } from './grid.ts';
import { buildNavGrid } from './grid.ts';
import { isFloorCell, tileAtCell } from './layout.ts';

const content: Content = loadContent();
const radius: number = content.player.radius;
const SIDES: readonly number[] = [-1, 0, 1];

function descentFloor(seed: number): ZoneDef {
  const host: ZoneDef | undefined = content.zones.get('under_hall_2');
  if (host === undefined) throw new Error('missing under_hall_2');
  return buildDescent(content, host, { zone: host.id, depth: 5, pins: [], route: { layout: 2, seed, choices: [] } });
}

function blocksAt(zone: ZoneDef, x: number, z: number): boolean {
  const surface: string | undefined = zone.floors[tileAtCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize))];
  return surface !== undefined && content.surfaces.get(surface)?.blocks === true;
}

function standsOn(zone: ZoneDef, x: number, z: number): boolean {
  const size: number = zone.cellSize;
  const column: number = Math.floor(x / size);
  const row: number = Math.floor(z / size);
  const reaches = (local: number, side: number): boolean => side === 0 || (side < 0 ? local < radius : size - local < radius);
  const onFloor: boolean = SIDES.every((dr: number): boolean => SIDES.every((dc: number): boolean => !reaches(x - column * size, dc) || !reaches(z - row * size, dr) || isFloorCell(zone, column + dc, row + dr)));
  return onFloor && !blocksAt(zone, x, z) && !blocksAt(zone, x - radius, z) && !blocksAt(zone, x + radius, z) && !blocksAt(zone, x, z - radius) && !blocksAt(zone, x, z + radius);
}

void test('a Descent floor is ground exactly where the hero fits on open tiles, whichever floor is drawn', (): void => {
  for (const seed of [104729, 209458, 314187]) {
    const zone: ZoneDef = descentFloor(seed);
    const grid: NavGrid = buildNavGrid(zone, content.props, content.surfaces, radius);
    let open: number = 0;
    for (let row: number = 0; row < grid.rows; row += 1) {
      for (let column: number = 0; column < grid.columns; column += 1) {
        const x: number = (column + 0.5) * grid.cellSize;
        const z: number = (row + 0.5) * grid.cellSize;
        const cell: number = grid.ground[row * grid.columns + column] ?? 0;
        assert.equal(cell === 1, standsOn(zone, x, z), `${seed} at ${column}, ${row}`);
        open += cell;
      }
    }
    assert.ok(open > 0 && open < grid.ground.length);
  }
});
