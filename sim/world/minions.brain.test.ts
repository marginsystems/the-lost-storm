import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, damageTo, dummy, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import type { MinionOrder } from './minion-types.ts';
import type { World, WorldEvent } from './types.ts';

const CALL: number = 0;

function called(): World {
  const world: World = shapeArena(['echo_company']);
  world.player.cooldowns = {};
  world.player.mana = world.player.stats.maxMana;
  cast(world, CALL, offset(4, 0));
  for (let waited: number = 0; waited < 2 && world.minions.length === 0; waited += SHAPE_DT) run(world, SHAPE_DT);
  return world;
}

void test('a brain on the world steers every minion instead of its data pilot', (): void => {
  const world: World = called();
  const target = dummy(world, offset(6, 0));
  const held: MinionOrder = { type: 'hold', facing: null };
  world.minionBrain = (): MinionOrder => held;
  const events: WorldEvent[] = run(world, 3);
  assert.ok(world.minions.length > 0);
  assert.ok(!events.some((event: WorldEvent): boolean => event.type === 'minion_strike'));
  assert.deepEqual(damageTo(events, target.id), []);
});

void test('a brain with no answer leaves the minion to its data pilot, which hunts', (): void => {
  const world: World = called();
  const target = dummy(world, offset(6, 0));
  world.minionBrain = (): MinionOrder | null => null;
  const events: WorldEvent[] = run(world, 3);
  assert.ok(damageTo(events, target.id).length > 0);
});
