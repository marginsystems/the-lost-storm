import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { standHeight } from '../../sim/nav/climb.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { LIVE_ZONE } from '../backend/live-protocol.ts';
import type { FloorAt } from '../render/others.ts';
import { othersFloor } from './hideout-floor.ts';

interface Spot {
  readonly x: number;
  readonly z: number;
}

const WORLD: World = worldIn(loadContent(), LIVE_ZONE, 1);

function spots(world: World): readonly Spot[] {
  const found: Spot[] = [];
  const size: number = world.zone.cellSize;
  for (let row: number = 0; row < world.zone.tiles.length; row += 1) {
    const width: number = world.zone.tiles[row]?.length ?? 0;
    for (let column: number = 0; column < width; column += 1) found.push({ x: (column + 0.5) * size, z: (row + 0.5) * size });
  }
  return found;
}

void test('the Hideout has raised ground, so a flat floor would sink anyone standing on it', (): void => {
  const raised: readonly Spot[] = spots(WORLD).filter((spot: Spot): boolean => standHeight(WORLD.zone, WORLD.content.props, spot.x, spot.z) > WORLD.zone.floorHeight + 0.1);
  assert.ok(raised.length > 0, 'some Hideout ground stands above the zone floor');
});

void test('other players and the Wayfarer stand on the ground under their own feet, as the hero does', (): void => {
  const floorAt: FloorAt = othersFloor(WORLD);
  for (const spot of spots(WORLD)) assert.equal(floorAt(spot.x, spot.z), standHeight(WORLD.zone, WORLD.content.props, spot.x, spot.z), `ground at ${String(spot.x)}, ${String(spot.z)}`);
});
