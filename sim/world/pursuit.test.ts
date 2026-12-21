import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { Vec2 } from '../math.ts';
import { withBodies } from '../nav/grid.ts';
import { pursuitGoal, pursuitGroup } from './pursuit.ts';
import { stepWorld } from './step.ts';

void test('a pack on a straight chase takes both sides and still gains ground', (): void => {
  const world = arena(19);
  const pack = Array.from({ length: 7 }, (_, i: number) => place(world, 'mended', { x: 3 + i * 1.3, z: 14 }));
  const start = pack.map((monster): number => monster.pos.x);
  for (let tick = 0; tick < 100; tick += 1) {
    stepWorld(world, tick === 0 ? [{ type: 'move', held: true, dest: { x: 26, z: 14 } }] : [], 1 / 60);
  }
  const sides = pack.map((monster): number => monster.pos.z - 14);
  assert.ok(Math.min(...sides) < -0.4 && Math.max(...sides) > 0.4, sides.join(','));
  for (const [i, monster] of pack.entries()) assert.ok(monster.pos.x > must(start[i], 'start') + 1);
});

void test('lone chasers and packs in a narrow passage keep the direct goal', (): void => {
  const world = arena(7);
  const first = place(world, 'mended', { x: 4, z: 14 });
  world.player.moving = true;
  const goal = (): Vec2 => pursuitGoal(world, pursuitGroup(world), first, world.player, 1);
  assert.deepEqual(goal(), world.player.pos);
  place(world, 'mended', { x: 5.5, z: 14 });
  assert.notDeepEqual(goal(), world.player.pos);
  world.grid = withBodies(world.grid, [13, 15].map((z: number) => ({ kind: 'capsule', from: { x: 3, z }, to: { x: 16, z }, radius: 0.5 })));
  assert.deepEqual(goal(), world.player.pos);
});
