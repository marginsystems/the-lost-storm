import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, QuestDef } from '../../sim/content/types.ts';
import { gateRoad } from '../../sim/world/gate-road.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { roadLine, stepGoal } from './quest-road.ts';

const CONTENT: Content = loadContent();

function questOf(id: string): QuestDef {
  return must(CONTENT.quests.get(id), id);
}

void test('a step says how many moments are left and what waits at its end', (): void => {
  const world: World = worldIn(CONTENT, 'hall_of_time', 1);
  const quest: QuestDef = questOf('road_storm');
  world.player.quests[quest.id] = 0;
  assert.equal(stepGoal(world, quest), '3 more moments · Reward: Magic item');
  world.player.quests[quest.id] = 2;
  assert.equal(stepGoal(world, quest), '1 more moment · Reward: Magic item');
  world.player.quests[quest.id] = 3;
  assert.equal(stepGoal(world, quest), '');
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
