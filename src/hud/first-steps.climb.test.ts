import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ObjectiveDef } from '../../sim/content/types.ts';
import { xpToNextLevel } from '../../sim/progression.ts';
import { grantXp } from '../../sim/world/character.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { climbGoal } from './first-steps.ts';

const content: Content = loadContent();
const gate: ObjectiveDef = must(content.quests.get('the_gate')?.objectives[0], 'the gate');

void test('at the fire the line under the goal says why the hero is sent back', (): void => {
  const world: World = worldIn(content, 'hideout', 1);
  world.player.level = 2;
  assert.equal(climbGoal(world, gate), gate.waiting);
});

void test('in the Hall the line says where to fight and counts down to the next level, until the gate opens', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 1);
  world.player.level = 2;
  const needed: number = xpToNextLevel(content.player.xp, 2);
  assert.equal(climbGoal(world, gate), `Fight where the lightning strikes · ${needed} XP to level 3`);
  grantXp(world, 50);
  assert.equal(climbGoal(world, gate), `Fight where the lightning strikes · ${needed - 50} XP to level 3`);
  world.player.level = 8;
  assert.equal(climbGoal(world, gate), '');
});

void test('no other step gets the line', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 1);
  assert.equal(climbGoal(world, null), '');
  assert.equal(climbGoal(world, must(content.quests.get('to_the_waystation')?.objectives[0], 'shelter')), '');
});
