import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZoneDef } from '../sim/content/types.ts';
import type { Vec2 } from '../sim/math.ts';
import { distance } from '../sim/math.ts';
import { zoneGrid } from '../sim/nav/marker-bodies.ts';
import type { NavGrid } from '../sim/nav/grid.ts';
import { isWalkable, routedGrid } from '../sim/nav/grid.ts';
import { findPath } from '../sim/nav/path.ts';
import { buildDescent, floorOf } from '../sim/world/descent-path.ts';
import { must } from '../test/support.ts';
import { DESCENT_WALK, freshStandstill, nextLeg, stoodStill } from './descent-walk.ts';
import { CONTENT } from './simulate-run.ts';

const LEGS = 24;

function floor(seed: number): { readonly zone: ZoneDef; readonly grid: NavGrid; readonly arena: Vec2 } {
  const host = must(CONTENT.zones.get('mended_ways'), 'ground');
  const zone = buildDescent(CONTENT, host, { zone: host.id, depth: 60, pins: [], route: { layout: 2, seed, choices: [] } });
  const path = must(floorOf(zone), 'path');
  return { zone, grid: routedGrid(zoneGrid(CONTENT, zone, {})), arena: { x: path.middle, z: path.arena } };
}

void test('legs lead from the entrance to the arena, each one short enough for the hero to find', (): void => {
  for (const seed of [2, 9, 31]) {
    const { zone, grid, arena } = floor(seed);
    let at: Vec2 = { x: zone.playerStart.x, z: zone.playerStart.z };
    let legs = 0;
    while (distance(at, arena) > 0 && legs < LEGS) {
      const next: Vec2 = must(nextLeg(grid, at, arena), 'leg');
      assert.ok(distance(at, next) <= DESCENT_WALK.stride * Math.SQRT2 + DESCENT_WALK.snap);
      assert.ok(isWalkable(grid, next.x, next.z));
      assert.ok(findPath(grid, at, next).length > 0);
      at = next;
      legs += 1;
    }
    assert.deepEqual(at, arena);
  }
});

void test('a place off the floor has no leg to it', (): void => {
  const { zone, grid } = floor(2);
  assert.equal(nextLeg(grid, zone.playerStart, { x: -500, z: -500 }), null);
});

void test('only a hero who neither moves nor fights for the whole patience has stood still', (): void => {
  const still = freshStandstill();
  const here: Vec2 = { x: 5, z: 5 };
  assert.equal(stoodStill(still, 1, here, false), false);
  assert.equal(stoodStill(still, DESCENT_WALK.patience, here, false), false);
  assert.equal(stoodStill(still, 1 + DESCENT_WALK.patience, here, false), true);
  assert.equal(stoodStill(still, 2 + DESCENT_WALK.patience, here, false), false);
  assert.equal(stoodStill(still, 2 + 2 * DESCENT_WALK.patience, here, true), false);
  assert.equal(stoodStill(still, 3 + 2 * DESCENT_WALK.patience, { x: 9, z: 5 }, false), false);
});
