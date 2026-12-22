import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standAt } from '../../test/moment-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ObjectiveDef, QuestDef } from '../content/types.ts';
import { clearMoments, forceStrike } from './moments.ts';
import { awaitedLevel, nextAction, questTarget, writtenLine } from './objective.ts';
import type { ObjectiveTarget } from './objective.ts';
import { setFlags } from './story.ts';
import type { MomentState, World } from './types.ts';

const CONTENT: Content = loadContent();
const QUEST: QuestDef = must([...CONTENT.quests.values()].find((quest: QuestDef): boolean => quest.objectives.some((step: ObjectiveDef): boolean => step.meanwhile !== undefined)), 'a quest that sends the hero elsewhere meanwhile');
const STEP: ObjectiveDef = must(QUEST.objectives.find((step: ObjectiveDef): boolean => step.meanwhile !== undefined), 'the waiting step');
const GROUND: string = must(STEP.meanwhile, 'the ground to fight on meanwhile');

function waiting(zone: string, level: number): World {
  const world: World = worldIn(CONTENT, zone, 3);
  setFlags(world, { first_moment: 'cleared', camp: 'reached', fire_lesson: 'given' });
  for (const quest of CONTENT.quests.values()) world.player.quests[quest.id] = quest.id === QUEST.id ? QUEST.objectives.indexOf(STEP) : quest.objectives.length;
  world.player.level = level;
  return world;
}

void test('while the gate waits for a level, the hero is sent from the fire to the place to earn it', (): void => {
  const world: World = waiting('hideout', 2);
  const target: ObjectiveTarget = must(questTarget(world, QUEST), 'a way to go');
  assert.equal(target.kind, 'exit');
  assert.equal(world.zone.exits.find((exit): boolean => exit.x === target.pos.x && exit.z === target.pos.z)?.to, GROUND);
  assert.match(nextAction(target, writtenLine(world, STEP)), /^Go to /);
});

void test('on that ground the marker stands on the nearest storm fight, and the line says what the wait is for', (): void => {
  const world: World = waiting(GROUND, 2);
  clearMoments(world);
  assert.equal(questTarget(world, QUEST), null);
  assert.equal(nextAction(null, writtenLine(world, STEP)), STEP.waiting);
  standAt(world, { x: 14, z: 30 });
  must(forceStrike(world, { x: 60, z: 30 }, 'campfire'), 'a far strike');
  const near: MomentState = must(forceStrike(world, { x: 24, z: 30 }, 'campfire'), 'a near strike');
  const target: ObjectiveTarget = must(questTarget(world, QUEST), 'the nearest fight');
  assert.equal(target.kind, 'spot');
  assert.deepEqual(target.pos, near.pos);
  assert.equal(nextAction(target, writtenLine(world, STEP)), STEP.waiting);
});

void test('the awaited level is known until the hero reaches it, and then the quest points at the gate again', (): void => {
  const world: World = waiting(GROUND, 2);
  const level: number = must(awaitedLevel(world, STEP), 'the awaited level');
  world.player.level = level - 1;
  assert.equal(awaitedLevel(world, STEP), level);
  world.player.level = level;
  assert.equal(awaitedLevel(world, STEP), null);
  assert.equal(questTarget(world, QUEST)?.kind, 'exit');
});

void test('an objective that names no other ground waits as it did', (): void => {
  const world: World = waiting('hideout', 2);
  const locked: ObjectiveDef = { id: 'later', type: 'talk', npc: 'warden_guide', talk: null, text: 'Ask later', waiting: 'Not yet', when: [{ type: 'level', atLeast: 99, not: false }], sets: {}, gift: null };
  assert.equal(awaitedLevel(world, locked), null);
});
