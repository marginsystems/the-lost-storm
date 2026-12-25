import assert from 'node:assert/strict';
import { test } from 'node:test';
import { echoesOf, slay, standAt } from '../../test/moment-support.ts';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { StrikeArea } from '../content/moment-types.ts';
import type { Content, QuestDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { SaveData } from '../save.ts';
import { parseSaveText, toSave } from '../save.ts';
import { questState } from './conditions.ts';
import { createWorld } from './create.ts';
import { clearMoments, forceStrike, strikeGround, wakeMoment } from './moments.ts';
import type { ObjectiveTarget } from './objective.ts';
import { objectiveTarget, pursuedQuests } from './objective.ts';
import { questPins } from './quest-pins.ts';
import { activeQuests, stepQuests } from './quests.ts';
import { stepWorld } from './step.ts';
import type { GroundItem, MomentState, NpcState, World, WorldEvent } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const HALL: string = 'hall_of_time';
const HIDEOUT: string = 'hideout';
const OUTSIDE: readonly (readonly [string, string])[] = [[HALL, 'east'], ['proving_ground', 'hideout'], ['keepers_gate', 'hall']];
const GUIDE: string = 'warden_guide';
const LESSON: QuestDef = must(CONTENT.quests.get('wardens_lesson'), 'the lesson');
const ROAD: readonly string[] = ['road_storm', 'road_long', 'road_half', 'road_sight'];
const BEFORE: readonly string[] = ['out_of_the_mist', 'the_first_taker', 'to_the_waystation'];
const RATE: number = 30;
const PATIENCE: number = 20;
const STRIKE: Vec2 = { x: 40, z: 30 };
const STAND_OFF: number = 12;
const LANDS: readonly (readonly [number, string])[] = [[1, 'road_storm'], [2, 'road_storm'], [4, 'road_storm'], [5, 'road_long'], [6, 'road_half'], [7, 'road_sight'], [8, 'the_gate'], [12, 'the_gate'], [30, 'the_gate']];

function stepsOf(id: string): number {
  return must(CONTENT.quests.get(id), id).objectives.length;
}

function go(world: World, zone: string, exit: string): void {
  enterZone(world, zoneOf(CONTENT, zone), { type: 'exit', exit });
  stepWorld(world, [], 1 / RATE);
}

function arrived(): World {
  const world: World = withoutGlitches(worldIn(CONTENT, HALL, 3));
  world.player.level = 2;
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1, to_the_waystation: 0 };
  world.player.flags['first_moment'] = 'cleared';
  world.player.flags['warden_met'] = 'met';
  go(world, HIDEOUT, 'west');
  return world;
}

function saved(level: number, zone: string, quests: Readonly<Record<string, number>>): SaveData {
  const world: World = worldIn(CONTENT, zone, 3);
  world.player.level = level;
  world.player.flags = { ...world.player.flags, opening: 'begun', first_moment: 'cleared', camp: 'reached' };
  world.player.quests = { ...Object.fromEntries(BEFORE.map((id: string): [string, number] => [id, stepsOf(id)])), ...quests };
  world.ground = [];
  return must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save');
}

function loaded(level: number, zone: string, quests: Readonly<Record<string, number>>): World {
  const world: World = withoutGlitches(createWorld(CONTENT, { seed: 9, save: saved(level, zone, quests) }));
  clearMoments(world);
  return world;
}

function activeIds(world: World): string[] {
  return activeQuests(world).map((quest: QuestDef): string => quest.id);
}

function gifts(world: World): GroundItem[] {
  return world.ground.filter((ground: GroundItem): boolean => ground.kept);
}

function guideOf(world: World): NpcState {
  return must(world.npcs.find((npc: NpcState): boolean => npc.def.id === GUIDE), 'the Guide');
}

function until(world: World, done: () => boolean, label: string): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < PATIENCE * RATE && !done(); step += 1) events.push(...stepWorld(world, [], 1 / RATE));
  assert.ok(done(), label);
  return events;
}

function hearTheLesson(world: World): WorldEvent[] {
  const events: WorldEvent[] = [...stepWorld(world, [{ type: 'talk', npcId: guideOf(world).id }], 1 / RATE)];
  events.push(...until(world, (): boolean => world.dialogue !== null, 'he answers'));
  assert.equal(world.dialogue?.talk.id, 'warden_guide_lesson');
  events.push(...stepWorld(world, [{ type: 'advance' }], 1 / RATE));
  assert.equal(world.dialogue, null);
  return events;
}

function win(world: World): void {
  standAt(world, { x: STRIKE.x - STAND_OFF, z: STRIKE.z });
  const moment: MomentState = must(forceStrike(world, STRIKE, 'campfire'), 'a strike');
  until(world, (): boolean => moment.phase !== 'mark', 'it lands');
  standAt(world, moment.pos);
  if (moment.phase === 'dormant') wakeMoment(world, moment, true);
  slay(world, echoesOf(world, moment));
  until(world, (): boolean => moment.outcome !== null, 'it ends');
  assert.equal(moment.outcome, 'resolved');
}

function reportWin(world: World): void {
  const moment: MomentState = must(forceStrike(world, { x: world.player.pos.x + STAND_OFF, z: world.player.pos.z }, 'campfire'), 'a strike');
  world.events = [{ type: 'moment_ended', moment, outcome: 'resolved', heroes: [world.player.id] }];
  stepQuests(world);
  clearMoments(world);
}

void test('reaching the Hideout opens the lesson and the road together, and the Guide is the first goal and the only one marked', (): void => {
  const world: World = arrived();
  assert.deepEqual(activeIds(world), [LESSON.id, 'road_storm']);
  const target: ObjectiveTarget = must(objectiveTarget(world), 'a goal');
  assert.equal(target.quest.id, LESSON.id);
  assert.equal(target.kind, 'person');
  assert.deepEqual(target.pos, guideOf(world).pos);
  assert.deepEqual(questPins(world), [{ kind: 'npc', npcId: guideOf(world).id }]);
});

void test('right after the lesson the way out is the goal and the only thing marked', (): void => {
  const world: World = arrived();
  hearTheLesson(world);
  assert.deepEqual(activeIds(world), ['road_storm']);
  assert.equal(objectiveTarget(world)?.kind, 'exit');
  assert.deepEqual(questPins(world), [{ kind: 'exit', exit: 'west' }]);
});

void test('a hero who walks out without the talk is led to the strike ground, and three won moments end the first step with its item', (): void => {
  const world: World = arrived();
  go(world, HALL, 'east');
  clearMoments(world);
  const target: ObjectiveTarget = must(objectiveTarget(world), 'a goal');
  const ground: StrikeArea = must(strikeGround(world), 'the strike ground');
  assert.equal(target.quest.id, 'road_storm');
  assert.equal(target.kind, 'spot');
  assert.deepEqual(target.pos, { x: ground.x, z: ground.z });
  assert.deepEqual(questPins(world), []);
  for (const [counted, items] of [[1, 0], [2, 0], [3, 1]] as const) {
    win(world);
    assert.equal(world.player.quests['road_storm'], counted);
    assert.equal(gifts(world).length, items);
  }
  assert.equal(questState(world, 'road_storm'), 'done');
  assert.deepEqual(activeIds(world), [LESSON.id, 'road_long']);
  assert.equal(questState(world, LESSON.id), 'active');
});

void test('the lesson is a goal in the Hideout and nowhere else', (): void => {
  const world: World = arrived();
  for (const [zone, exit] of OUTSIDE) {
    go(world, zone, exit);
    assert.equal(questState(world, LESSON.id), 'active', zone);
    assert.deepEqual(pursuedQuests(world).map((quest: QuestDef): string => quest.id), ['road_storm'], zone);
    assert.equal(objectiveTarget(world)?.quest.id, 'road_storm', zone);
    go(world, HIDEOUT, 'west');
    assert.equal(objectiveTarget(world)?.kind, 'person', zone);
    assert.equal(objectiveTarget(world)?.quest.id, LESSON.id, zone);
  }
});

void test('a hero who comes back for the lesson finds the Guide first again, and it gives its skill point once and moves nothing on the road', (): void => {
  const world: World = arrived();
  go(world, HALL, 'east');
  clearMoments(world);
  for (let won: number = 0; won < 4; won += 1) reportWin(world);
  assert.equal(world.player.quests['road_long'], 1);
  assert.equal(gifts(world).length, 1);
  go(world, HIDEOUT, 'west');
  assert.equal(objectiveTarget(world)?.quest.id, LESSON.id);
  assert.deepEqual(questPins(world), [{ kind: 'npc', npcId: guideOf(world).id }]);
  const points: number = world.player.skillPoints;
  const events: readonly WorldEvent[] = hearTheLesson(world);
  assert.deepEqual(events.flatMap((event: WorldEvent): string[] => (event.type === 'chart_point' ? [event.source] : [])), ['fire_lesson']);
  assert.equal(world.player.skillPoints, points + 1);
  assert.equal(world.player.flags['fire_lesson'], 'given');
  assert.equal(world.player.quests['road_long'], 1);
  assert.equal(gifts(world).length, 1);
  assert.deepEqual(questPins(world), [{ kind: 'exit', exit: 'west' }]);
  const again: World = createWorld(CONTENT, { seed: 5, save: must(parseSaveText(CONTENT, JSON.stringify(toSave(world))), 'save') });
  stepWorld(again, [], 1 / RATE);
  assert.equal(again.player.skillPoints, points + 1);
  assert.deepEqual(activeIds(again), ['road_long']);
});

void test('a save with the lesson still open gets the step that fits its level, and nothing for the steps it skips', (): void => {
  for (const [level, step] of LANDS) {
    for (const zone of [HIDEOUT, HALL]) {
      const world: World = loaded(level, zone, { wardens_lesson: 0 });
      const label: string = `level ${level} in ${zone}`;
      assert.deepEqual(activeIds(world), [LESSON.id, step], label);
      assert.equal(objectiveTarget(world)?.quest.id, zone === HIDEOUT ? LESSON.id : step, label);
      stepWorld(world, [], 1 / RATE);
      assert.deepEqual(activeIds(world), [LESSON.id, step], label);
      assert.deepEqual(gifts(world), [], label);
    }
  }
});

void test('a step already under way keeps its count on load, with the lesson heard or still open', (): void => {
  for (const heard of [0, 1]) {
    for (const [index, step] of ROAD.entries()) {
      const finished: Readonly<Record<string, number>> = Object.fromEntries(ROAD.slice(0, index).map((id: string): [string, number] => [id, stepsOf(id)]));
      const world: World = loaded(2, HALL, { wardens_lesson: heard, ...finished, [step]: 2 });
      assert.equal(world.player.quests[step], 2, step);
      assert.deepEqual(activeIds(world), heard === 0 ? [LESSON.id, step] : [step], step);
      assert.equal(objectiveTarget(world)?.quest.id, step, step);
      assert.deepEqual(gifts(world), [], step);
    }
  }
});

void test('the road gives one item at the end of each step, whether the lesson comes first, on the way or never', (): void => {
  const ends: readonly number[] = ROAD.map((_: string, index: number): number => ROAD.slice(0, index + 1).reduce((sum: number, id: string): number => sum + stepsOf(id), 0));
  const whole: number = must(ends.at(-1), 'the last step');
  for (const heardAfter of [0, 5, 20, null]) {
    const world: World = arrived();
    for (let won: number = 0; won <= whole; won += 1) {
      if (won > 0) reportWin(world);
      if (won === heardAfter) {
        go(world, HIDEOUT, 'west');
        hearTheLesson(world);
      }
      assert.equal(gifts(world).length, ends.filter((end: number): boolean => end <= won).length, `heard after ${heardAfter ?? 'never'}, ${won} won`);
    }
    assert.deepEqual(activeIds(world), heardAfter === null ? [LESSON.id, 'the_gate'] : ['the_gate']);
  }
});
