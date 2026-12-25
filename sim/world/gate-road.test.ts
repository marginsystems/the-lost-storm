import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withRoadGifts } from '../../test/quest-support.ts';
import { must, withoutGlitches, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, QuestDef } from '../content/types.ts';
import { xpToNextLevel } from '../progression.ts';
import type { SaveData } from '../save.ts';
import { parseSaveText, toSave } from '../save.ts';
import { grantXp } from './character.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { gateLevel, gateRoad, momentsLeft } from './gate-road.ts';
import { forceStrike } from './moments.ts';
import { objectiveTarget } from './objective.ts';
import { activeQuests, stepQuests } from './quests.ts';
import type { GroundItem, MomentState, World } from './types.ts';

const CONTENT: Content = withRoadGifts(loadContent());
const BEFORE: readonly string[] = ['out_of_the_mist', 'the_first_taker', 'to_the_waystation', 'wardens_lesson'];
const ROAD: readonly string[] = ['road_storm', 'road_long', 'road_half', 'road_sight'];

function questOf(id: string): QuestDef {
  return must(CONTENT.quests.get(id), `quest ${id}`);
}

function ids(world: World): string[] {
  return activeQuests(world).map((quest: QuestDef): string => quest.id);
}

function olderSave(level: number, gate: number): SaveData {
  const world: World = worldIn(CONTENT, 'hideout', 3);
  world.player.level = level;
  world.player.flags['opening'] = 'begun';
  world.player.flags['fire_lesson'] = 'given';
  world.player.quests = { ...Object.fromEntries(BEFORE.map((id: string): [string, number] => [id, questOf(id).objectives.length])), the_gate: gate };
  return must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save');
}

function rarities(world: World): string[] {
  return world.ground.flatMap((ground: GroundItem): string[] => (ground.content.kind === 'item' ? [ground.content.item.rarity] : []));
}

function onTheRoad(): World {
  const world: World = withoutGlitches(createWorld(CONTENT, { seed: 4, save: olderSave(2, 0) }));
  world.events = [];
  return world;
}

function placedMoment(world: World): MomentState {
  return must(forceStrike(world, { x: world.player.pos.x + 9, z: world.player.pos.z }, 'campfire'), 'a moment');
}

function putDown(world: World, count: number): void {
  for (let index: number = 0; index < count; index += 1) {
    const moment: MomentState = placedMoment(world);
    world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: [world.player.id] }];
    stepQuests(world);
  }
}

void test('a player already on the way to the gate lands on the step that fits their level, and past level 8 on the gate itself', (): void => {
  const lands: readonly (readonly [number, string])[] = [[2, 'road_storm'], [3, 'road_storm'], [4, 'road_storm'], [5, 'road_long'], [6, 'road_half'], [7, 'road_sight'], [8, 'the_gate'], [9, 'the_gate'], [30, 'the_gate']];
  for (const [level, step] of lands) {
    const world: World = createWorld(CONTENT, { seed: 9, save: olderSave(level, 0) });
    assert.deepEqual(ids(world), [step], `level ${level}`);
    assert.notEqual(objectiveTarget(world), null, `level ${level} is shown where to go`);
  }
});

void test('a player whose gate is behind them never sees the road again', (): void => {
  for (const level of [8, 12, 60]) {
    const world: World = createWorld(CONTENT, { seed: 9, save: olderSave(level, 1) });
    assert.equal(questState(world, 'the_gate'), 'done');
    for (const id of ROAD) assert.equal(questState(world, id), 'done', id);
    assert.deepEqual(ids(world), []);
  }
});

void test('the gate stays off the list until the last step is done or level 8 is reached', (): void => {
  const world: World = onTheRoad();
  assert.deepEqual(ids(world), ['road_storm']);
  grantXp(world, 1);
  while (world.player.level < 8) grantXp(world, xpToNextLevel(CONTENT.player.xp, world.player.level));
  stepQuests(world);
  assert.deepEqual(ids(world), ['the_gate']);
});

void test('the share of the road walked rises with every point of experience and ends at the gate', (): void => {
  const world: World = onTheRoad();
  const quest: QuestDef = questOf('road_storm');
  assert.equal(gateLevel(CONTENT, 'the_gate'), 8);
  assert.equal(must(gateRoad(world, quest), 'the road').share, 0);
  let last: number = 0;
  while (world.player.level < 8) {
    grantXp(world, 40);
    const road = gateRoad(world, quest);
    if (road === null) break;
    assert.equal(road.gate.id, 'the_gate');
    assert.ok(road.share > last && road.share < 1, `${road.share} after ${last}`);
    last = road.share;
  }
  assert.ok(last > 0.95);
  assert.equal(gateRoad(world, quest), null);
  world.player.level = 1;
  assert.equal(must(gateRoad(world, quest), 'the road').share, 0);
  assert.equal(gateRoad(world, questOf('the_first_taker')), null);
});

void test('every step counts its moments down and ends with one sure item', (): void => {
  for (const id of ROAD) {
    const quest: QuestDef = questOf(id);
    assert.ok(quest.objectives.every((objective): boolean => objective.type === 'moment'), id);
    assert.deepEqual(quest.objectives.map((objective): number => objective.gift?.items ?? 0), quest.objectives.map((_, index: number): number => (index === quest.objectives.length - 1 ? 1 : 0)), id);
    assert.equal(new Set<string>(quest.objectives.map((objective): string => objective.id)).size, quest.objectives.length);
  }
  const world: World = onTheRoad();
  const first: QuestDef = questOf('road_storm');
  assert.equal(momentsLeft(first, world.player), 3);
  putDown(world, 2);
  assert.equal(momentsLeft(first, world.player), 1);
  assert.equal(momentsLeft(questOf('road_long'), world.player), 0);
  assert.deepEqual(rarities(world), []);
  putDown(world, 1);
  assert.equal(questState(world, 'road_storm'), 'done');
  assert.deepEqual(ids(world), ['road_long']);
  assert.equal(rarities(world).length, 1);
  assert.notEqual(rarities(world)[0], 'common');
  putDown(world, 26);
  assert.deepEqual(ids(world), ['the_gate']);
  assert.equal(rarities(world).length, 4);
  assert.ok(!rarities(world).includes('common'));
  assert.ok(['rare', 'stormtouched'].includes(rarities(world)[3] ?? ''));
});
