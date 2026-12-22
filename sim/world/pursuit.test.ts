import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place, ARENA_CONTENT } from '../../test/arena-support.ts';
import { must, worldIn } from '../../test/support.ts';
import type { Vec2 } from '../math.ts';
import { withBodies, routedGrid, isWalkable } from '../nav/grid.ts';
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

void test('queued chasers resume through a free pursuit lane but wait in a narrow passage', (): void => {
  for (const narrow of [false, true]) {
    const world = arena(7);
    const first = place(world, 'mended', { x: 8, z: 14 });
    const front = place(world, 'mended', { x: 9.2, z: 14 + first.radius * 1.32 });
    front.root = 3;
    first.stance = 'approach';
    first.stalledFor = 0;
    first.restTime = 0.6;
    if (narrow) world.grid = withBodies(world.grid, [13, 15].map((z: number) => ({ kind: 'capsule', from: { x: 3, z }, to: { x: 16, z }, radius: 0.5 })));
    for (let frame = 0; frame < 45; frame++) stepWorld(world, [], 1 / 60);
    assert.equal(first.pos.x > 8.01, !narrow);
  }
});

void test('packed skeletons break formation before the bend on the third floor of Hourfall Caves', (): void => {
  const world = worldIn(ARENA_CONTENT, 'under_hall_3', 17);
  world.monsters = [];
  world.player.pos = { x: 78, z: 104 };
  const pack = Array.from({ length: 9 }, (_, i: number) => place(world, 'bone_sentinel', { x: 67 + i * 1.04, z: 104 }));
  const grid = routedGrid(world.grid);
  for (let tick = 0; tick < 360; tick++) {
    stepWorld(world, tick === 0 ? [{ type: 'move', held: true, dest: { x: 91, z: 104 } }] : [], 1 / 60);
    for (const m of pack) assert.ok(isWalkable(grid, m.pos.x, m.pos.z));
    if (tick === 179) {
      assert.ok(world.player.pos.x > 90);
      assert.ok(pack.filter((m) => m.pos.z > 104.7).length >= 3);
      assert.ok(pack.filter((m) => m.pos.z < 103.3).length >= 3);
    }
  }
  for (const [i, m] of pack.entries()) assert.ok(m.pos.x > 67 + i * 1.04 + 6);
});
