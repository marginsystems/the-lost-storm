import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { CALM, createCalmWatch, fighting } from './calm.ts';
import type { CalmWatch } from './calm.ts';

const STEP = 0.1;

void test('a watch for fights alone goes by the foes and gives them a moment to be over', (): void => {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const foe: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.alive), 'a living monster in the hall');
  for (const monster of world.monsters) monster.aggro = false;
  world.player.pos.x = foe.pos.x + 2;
  world.player.pos.z = foe.pos.z;
  const peace: CalmWatch = createCalmWatch(fighting);
  assert.equal(peace.step(world, STEP), true);
  foe.aggro = true;
  assert.equal(peace.step(world, STEP), false);
  foe.aggro = false;
  assert.equal(peace.step(world, STEP), false);
  assert.equal(peace.step(world, CALM.restSeconds), true);
});
