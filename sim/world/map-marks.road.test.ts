import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import type { QuestMark } from './map-marks.ts';
import { questMarks } from './map-marks.ts';
import { clearMoments, forceStrike } from './moments.ts';
import type { ObjectiveTarget } from './objective.ts';
import { objectiveTarget } from './objective.ts';
import { stepWorld } from './step.ts';
import type { MomentState, NpcState, World } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const HALL: string = 'hall_of_time';
const HIDEOUT: string = 'hideout';
const DT: number = 1 / 30;
const PATIENCE: number = 600;

function go(world: World, zone: string, exit: string): void {
  enterZone(world, zoneOf(CONTENT, zone), { type: 'exit', exit });
  stepWorld(world, [], DT);
  clearMoments(world);
}

function arrived(): World {
  const world: World = withoutGlitches(worldIn(CONTENT, HALL, 3));
  world.player.level = 2;
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 1, to_the_waystation: 0 };
  Object.assign(world.player.flags, { first_moment: 'cleared', warden_met: 'met' });
  go(world, HIDEOUT, 'west');
  return world;
}

function person(world: World, id: string): NpcState {
  return must(world.npcs.find((npc: NpcState): boolean => npc.def.id === id), id);
}

function hear(world: World, id: string): void {
  stepWorld(world, [{ type: 'talk', npcId: person(world, id).id }], DT);
  for (let step: number = 0; step < PATIENCE && world.dialogue === null; step += 1) stepWorld(world, [], DT);
  assert.notEqual(world.dialogue, null);
  while (world.dialogue !== null) stepWorld(world, [{ type: 'advance' }], DT);
}

function markOn(quest: string, npc: NpcState): QuestMark {
  return { quest, pos: { x: npc.pos.x, z: npc.pos.z }, here: true };
}

function markOut(world: World, quest: string, to: string): QuestMark {
  const exit: ZoneExit = must(world.zone.exits.find((way: ZoneExit): boolean => way.to === to), `the way to ${to}`);
  return { quest, pos: { x: exit.x, z: exit.z }, here: false };
}

void test('on the first arrival and on every return the map marks the Guide alone, and after the lesson the way out alone', (): void => {
  const world: World = arrived();
  assert.deepEqual(questMarks(world), [markOn('wardens_lesson', person(world, 'warden_guide'))]);
  go(world, HALL, 'east');
  assert.deepEqual(questMarks(world).map((mark: QuestMark): string => mark.quest), ['road_storm']);
  go(world, HIDEOUT, 'west');
  assert.deepEqual(questMarks(world), [markOn('wardens_lesson', person(world, 'warden_guide'))]);
  hear(world, 'warden_guide');
  assert.deepEqual(questMarks(world), [markOut(world, 'road_storm', HALL)]);
});

void test('a road step keeps its mark on the way out beside a person of a later quest, and a quest that is no road step keeps it beside the Guide', (): void => {
  const world: World = arrived();
  hear(world, 'warden_guide');
  world.player.flags['ledger_keeper_defeated'] = 'defeated';
  world.player.flags['reeve_freed'] = 'freed';
  world.player.quests['the_count'] = 1;
  go(world, HALL, 'east');
  go(world, HIDEOUT, 'west');
  assert.deepEqual(questMarks(world), [markOut(world, 'road_storm', HALL), markOn('the_count', person(world, 'reeve'))]);
  world.player.quests = { ...world.player.quests, wardens_lesson: 0, road_storm: 3, the_bottom: 0, the_count: 2 };
  delete world.player.flags['fire_lesson'];
  delete world.player.flags['reeve_freed'];
  world.player.flags['keeper_defeated'] = 'defeated';
  go(world, HALL, 'east');
  go(world, HIDEOUT, 'west');
  const marks: readonly QuestMark[] = questMarks(world);
  assert.deepEqual(marks.map((mark: QuestMark): string => `${mark.quest} ${mark.here ? 'here' : 'out'}`), ['wardens_lesson here', 'the_bottom out']);
});

void test('while the gate waits for a level the map marks what the arrow points at: the way to the Hall, and there each strike', (): void => {
  const world: World = arrived();
  hear(world, 'warden_guide');
  world.player.quests = { ...world.player.quests, road_storm: 3, road_long: 8, road_half: 10, road_sight: 8, the_gate: 0 };
  world.player.level = 7;
  const out: ObjectiveTarget = must(objectiveTarget(world), 'the way to the Hall');
  assert.deepEqual(questMarks(world), [markOut(world, 'the_gate', HALL)]);
  assert.deepEqual(questMarks(world)[0]?.pos, out.pos);
  go(world, HALL, 'east');
  assert.equal(objectiveTarget(world), null);
  assert.deepEqual(questMarks(world), []);
  const strike: MomentState = must(forceStrike(world, { x: 40, z: 30 }, 'campfire'), 'a strike');
  assert.deepEqual(objectiveTarget(world)?.pos, strike.pos);
  assert.deepEqual(questMarks(world), [{ quest: 'the_gate', pos: { x: strike.pos.x, z: strike.pos.z }, here: true }]);
  world.player.level = 8;
  assert.deepEqual(questMarks(world).map((mark: QuestMark): boolean => mark.here), [false]);
});
