import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, QuestDef } from '../content/types.ts';
import type { ObjectiveTarget } from './objective.ts';
import { exitToward, nextAction, questTarget, waypointToward } from './objective.ts';
import { setFlags } from './story.ts';
import type { World } from './types.ts';

const CONTENT: Content = loadContent();
const SHORE: QuestDef = must(CONTENT.quests.get('the_uncounted_shore'), 'the Uncounted Shore');

function afterTheThreshold(zone: string, waypoints: readonly string[]): World {
  const world: World = worldIn(CONTENT, zone, 5);
  world.player.waypoints.push(...waypoints);
  setFlags(world, { reeve_freed: 'freed', threshold_choice: 'released' });
  return world;
}

void test('from the Hideout the way on into Act IV is the waypoint to the Landing', (): void => {
  const world: World = afterTheThreshold('hideout', ['hideout', 'the_landing']);
  const target: ObjectiveTarget = must(questTarget(world, SHORE), 'a target');
  assert.equal(target.kind, 'waypoint');
  assert.equal(target.name, 'The Landing');
  assert.deepEqual(target.pos, { x: must(world.zone.waypoint, 'a waypoint').x, z: must(world.zone.waypoint, 'a waypoint').z });
  assert.match(nextAction(target, target.objective.text), /waypoint to the Landing/i);
});

void test('without the Landing waypoint lit the tracker never offers a waypoint', (): void => {
  const world: World = afterTheThreshold('hideout', ['hideout']);
  assert.notEqual(questTarget(world, SHORE)?.kind, 'waypoint');
});

void test('a waypoint one zone from the goal is not worth more than the road beside it', (): void => {
  const world: World = afterTheThreshold('the_threshold', ['the_threshold', 'the_landing']);
  setFlags(world, { threshold_custodian_defeated: 'defeated' });
  assert.notEqual(questTarget(world, SHORE)?.kind, 'waypoint');
});

void test('in the Landing the tracker points at the road out, not a waypoint', (): void => {
  const world: World = afterTheThreshold('the_landing', ['hideout', 'the_landing']);
  const target: ObjectiveTarget = must(questTarget(world, SHORE), 'a target');
  assert.equal(target.kind, 'exit');
  assert.equal(target.name, 'The Open Crossing');
});

void test('an Act I quest that would only start after Act I ended starts already closed', (): void => {
  const world: World = afterTheThreshold('the_landing', ['the_landing']);
  setFlags(world, { keeper_defeated: 'defeated' });
  assert.equal(world.player.quests['the_bottom'], must(CONTENT.quests.get('the_bottom'), 'the Bottom').objectives.length);
});

void test('a goal list that names the current zone still finds the road to the other goals', (): void => {
  const world: World = afterTheThreshold('the_landing', ['the_landing']);
  assert.equal(exitToward(world, ['the_landing', 'open_crossing'])?.id, 'onward');
});

void test('no waypoint is offered while the hero already stands in a goal zone', (): void => {
  const world: World = afterTheThreshold('hideout', ['hideout', 'the_landing']);
  assert.equal(waypointToward(world, ['hideout', 'open_crossing']), null);
});
