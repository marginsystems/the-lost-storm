import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZoneDef } from '../../sim/content/types.ts';
import { OUTPOST_ZONE, ROAD_CONTENT, roadZone } from '../../test/road-support.ts';
import { fringeOffset, GROUND, groundBatches } from './ground.ts';

void test('silt meets cobble at the same height on all four sides of a street tile', (): void => {
  const street: ZoneDef = roadZone({ cellSize: 3, floorHeight: 1.5, terrain: null, tiles: ['ccc', 'csc', 'ccc'], floors: { c: 'cobble', s: 'silt' } });
  const ground = groundBatches(ROAD_CONTENT, street);
  const edge = ground.fringe.get('silt');
  assert.ok(edge);
  const offset: number = fringeOffset(street);
  let joined: number = 0;
  for (let vertex: number = 0; vertex < edge.positions.length / 3; vertex += 1) {
    if (edge.colors[4 * vertex + 3] !== 1) continue;
    const y = edge.positions[3 * vertex + 1];
    assert.ok(y !== undefined && Math.abs(y + offset - street.floorHeight) < 1e-6);
    joined += 1;
  }
  assert.ok(joined >= 4 * GROUND.divisions);
  assert.equal(fringeOffset(OUTPOST_ZONE), 0);
});
