import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, QuestDef } from '../../sim/content/types.ts';
import { gateRoad } from '../../sim/world/gate-road.ts';
import type { World } from '../../sim/world/types.ts';
import { withGift } from '../../test/quest-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { roadLine, stepGoal } from './quest-road.ts';

const CONTENT: Content = loadContent();

function questOf(id: string): QuestDef {
  return must(CONTENT.quests.get(id), id);
}

void test('a step says how many moments are left, and what waits at its end when something does', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  const plain: QuestDef = questOf('road_storm');
  const giving: QuestDef = withGift(plain, 'magic');
  world.player.quests[plain.id] = 0;
  assert.equal(stepGoal(world, plain), '3 more moments');
  assert.equal(stepGoal(world, giving), '3 more moments · Reward: Magic item');
  world.player.quests[plain.id] = 2;
  assert.equal(stepGoal(world, plain), '1 more moment');
  assert.equal(stepGoal(world, giving), '1 more moment · Reward: Magic item');
  world.player.quests[plain.id] = 3;
  assert.equal(stepGoal(world, plain), '');
  assert.equal(stepGoal(world, giving), '');
});

void test('a quest that leads to no gate says nothing about moments', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  world.player.quests['the_first_taker'] = 0;
  assert.equal(stepGoal(world, questOf('the_first_taker')), '');
  assert.equal(stepGoal(world, questOf('the_gate')), '');
});

void test('the bar names the gate and how much of the way is behind the hero, in whole percent', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  const quest: QuestDef = questOf('the_gate');
  const line = (): string => roadLine(must(gateRoad(world, quest), 'the road'));
  world.player.level = 2;
  assert.equal(line(), 'The Last Gate · 0% of the way');
  world.player.level = 6;
  world.player.xp = 100;
  assert.equal(line(), 'The Last Gate · 50% of the way');
  world.player.level = 8;
  assert.equal(gateRoad(world, quest), null);
});
