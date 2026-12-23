import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VfxImpact } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { facingOf } from '../../sim/math.ts';
import { isSolid } from '../../sim/nav/grid.ts';
import type { World } from '../../sim/world/types.ts';
import { roadWorld, roadZone } from '../../test/road-support.ts';
import { endOf, impactOfEnd } from './projectile-views.ts';

const IMPACT: VfxImpact = { sparks: 10, flash: 1 };

void test('a solid shot that hits a body leaves the pieces to the body, and keeps its light', (): void => {
  assert.deepEqual(impactOfEnd(IMPACT, 'body', 'quarrel'), { sparks: 0, flash: 1 });
});

void test('a solid shot that hits a wall throws its own sparks, because no body is there to throw any', (): void => {
  assert.deepEqual(impactOfEnd(IMPACT, 'wall', 'quarrel'), IMPACT);
});

void test('a spell still bursts on what it hits', (): void => {
  assert.deepEqual(impactOfEnd(IMPACT, 'body', 'comet'), IMPACT);
  assert.deepEqual(impactOfEnd(IMPACT, 'wall', 'comet'), IMPACT);
});

void test('a shot that hits nothing ends with a small burst of its own, solid or not', (): void => {
  const missed: VfxImpact = impactOfEnd(IMPACT, 'air', 'quarrel');
  assert.ok(missed.sparks > 0 && missed.sparks < IMPACT.sparks);
  assert.deepEqual(impactOfEnd(IMPACT, 'air', 'ember'), missed);
});

void test('the place where a shot stops tells a wall from a body', (): void => {
  const world: World = roadWorld(roadZone({ tiles: ['wwww www', 'wwww www', 'wwww www', 'wwww www'] }));
  const open: Vec2 = { x: 8, z: 8 };
  const wall: Vec2 = { x: 18, z: 8 };
  assert.ok(isSolid(world.grid, wall.x, wall.z) && !isSolid(world.grid, open.x, open.z));
  const facing: number = facingOf({ x: 1, z: 0 });
  assert.equal(endOf(world, wall, facing, true), 'wall');
  assert.equal(endOf(world, open, facing, true), 'body');
  assert.equal(endOf(world, open, facing, false), 'air');
});
