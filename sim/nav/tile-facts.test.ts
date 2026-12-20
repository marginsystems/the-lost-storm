import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, SurfaceDef, ZoneDef } from '../content/types.ts';
import { isFloorCell, tileAtCell } from './layout.ts';
import { tileFacts, tileSteps } from './tile-facts.ts';
import type { TileFacts } from './tile-facts.ts';

const content: Content = loadContent();

void test('every tile of every zone reads the same from the facts as from the tile map, one tile past the edge included', (): void => {
  let blocking: number = 0;
  for (const zone of content.zones.values()) {
    const facts: TileFacts = tileFacts(zone, content.surfaces);
    for (let row: number = -1; row <= facts.rows; row += 1) {
      for (let column: number = -1; column <= facts.columns; column += 1) {
        const at: number = (row + 1) * facts.stride + column + 1;
        const surface: SurfaceDef | undefined = content.surfaces.get(zone.floors[tileAtCell(zone, column, row)] ?? '');
        assert.equal(facts.floor[at] === 1, isFloorCell(zone, column, row));
        assert.equal(facts.blocks[at] === 1, surface?.blocks === true);
        assert.equal(facts.pace[at], Math.fround(surface?.pace ?? 1));
        blocking += facts.blocks[at] ?? 0;
      }
    }
    assert.equal(facts.anyBlocks, facts.blocks.includes(1));
  }
  assert.ok(blocking > 0);
});

void test('a short row of tiles reads as no floor past its end', (): void => {
  const base: ZoneDef | undefined = content.zones.get('hall_of_time');
  if (base === undefined) throw new Error('missing hall_of_time');
  const tile: string = Object.keys(base.floors)[0] ?? '';
  const facts: TileFacts = tileFacts({ ...base, tiles: [tile.repeat(3), tile] }, content.surfaces);
  assert.deepEqual([facts.columns, facts.rows], [3, 2]);
  assert.deepEqual([...facts.floor.subarray(facts.stride * 2, facts.stride * 3)], [0, 1, 0, 0, 0]);
});

void test('steps name the tile under each cell, with everything outside the map in the rim around it', (): void => {
  assert.deepEqual([...tileSteps(6, 0.5, 0, 1, 3)], [1, 1, 2, 2, 3, 3]);
  assert.deepEqual([...tileSteps(6, 0.5, -0.4, 1, 3)], [0, 1, 1, 2, 2, 3]);
  assert.deepEqual([...tileSteps(6, 0.5, 0.4, 1, 3)], [1, 2, 2, 3, 3, 4]);
  assert.deepEqual([...tileSteps(2, 0.5, -9, 1, 3)], [0, 0]);
  assert.deepEqual([...tileSteps(2, 0.5, 9, 1, 3)], [4, 4]);
});
