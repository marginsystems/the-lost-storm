import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DT, run, standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { forceStrike, MOMENTS } from './moments.ts';
import { stepWorld } from './step.ts';
import type { MomentState, World } from './types.ts';

const CONTENT: Content = loadContent();
const BEYOND: Vec2 = { x: 46, z: 33 };

function approach(dest: Vec2, cleared: boolean): { world: World; moment: MomentState } {
  const world: World = worldIn(CONTENT, 'hall_of_time', 4);
  world.monsters = [];
  if (cleared) world.player.flags['first_moment'] = 'cleared';
  const moment: MomentState = must(forceStrike(world, { x: 38, z: 30 }, 'first_fire'), 'campfire');
  run(world, CONTENT.moments.telegraph + DT);
  standAt(world, { x: 30, z: 33 });
  stepWorld(world, [{ type: 'move', held: false, dest }], DT);
  for (let tick: number = 0; tick < 90 && moment.phase === 'dormant'; tick += 1) stepWorld(world, [], DT);
  assert.equal(moment.phase, 'awake');
  return { world, moment };
}

void test('a single click across the first fight cannot abandon it without further input', (): void => {
  const { world, moment } = approach(BEYOND, false);
  run(world, 3);
  assert.equal(moment.phase, 'awake');
  assert.ok(distance(world.player.pos, moment.pos) < moment.def.radius);
  assert.equal(world.player.xp, 0);
  assert.equal(world.player.flags['first_moment'], undefined);
});

void test('a new move after the first fight wakes still lets the hero retreat, and the fight waits a while before it goes', (): void => {
  const { world, moment } = approach(BEYOND, false);
  world.player.invulnerable = 1e9;
  stepWorld(world, [{ type: 'move', held: false, dest: BEYOND }], DT);
  run(world, 4);
  assert.ok(distance(world.player.pos, moment.pos) > moment.def.radius);
  assert.equal(moment.phase, 'awake');
  run(world, MOMENTS.strayLimit);
  assert.equal(moment.outcome, 'left');
});

void test('a destination inside the first fight stays active', (): void => {
  const dest: Vec2 = { x: 38, z: 33 };
  const { world } = approach(dest, false);
  assert.deepEqual(world.player.intent, { type: 'move', dest });
  assert.ok(world.player.path.length > 0);
});

void test('after the introductory fight a through click still crosses the circle', (): void => {
  const { world, moment } = approach(BEYOND, true);
  run(world, 4);
  assert.equal(moment.outcome, 'left');
});
