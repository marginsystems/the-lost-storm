import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { SceneDef } from '../content/scene-types.ts';
import type { Content, NpcDef, QuestDef, TalkDef } from '../content/types.ts';
import { hasNews } from './dialogue.ts';
import type { ObjectiveTarget } from './objective.ts';
import { objectiveTarget } from './objective.ts';
import { questPins } from './quest-pins.ts';
import type { QuestPin } from './quest-pins.ts';
import type { NpcState, World } from './types.ts';

const SHIPPED: Content = loadContent();
const HALL: string = 'hall_of_time';
const HIDEOUT: string = 'hideout';
const LESSON: string = 'wardens_lesson';
const GUIDE: string = 'warden_guide';
const TRADER: string = 'warden_trader';
const TALKERS: readonly string[] = [TRADER, GUIDE];
const WAY_OUT: QuestPin = { kind: 'exit', exit: 'west' };

function withTraderNews(): Content {
  const trader: NpcDef = must(SHIPPED.npcs.get(TRADER), TRADER);
  const news: TalkDef = { id: 'trader_news', once: true, pick: false, when: [], lines: trader.talks[0]?.lines ?? [] };
  return { ...SHIPPED, npcs: new Map<string, NpcDef>([...SHIPPED.npcs, [TRADER, { ...trader, talks: [news, ...trader.talks] }]]) };
}

const CONTENT: Content = withTraderNews();
const ROAD: readonly QuestDef[] = [...CONTENT.quests.values()].filter((quest: QuestDef): boolean => quest.toward !== undefined);

function atTheFire(step: string): World {
  const world: World = withoutGlitches(worldIn(CONTENT, HIDEOUT, 3));
  const order: readonly QuestDef[] = [...CONTENT.quests.values()];
  const earlier: readonly QuestDef[] = order.slice(0, order.findIndex((quest: QuestDef): boolean => quest.id === step));
  world.player.level = 2;
  world.player.quests = { ...Object.fromEntries(earlier.map((quest: QuestDef): [string, number] => [quest.id, quest.objectives.length])), [step]: 0 };
  if (step !== LESSON) world.player.flags['fire_lesson'] = 'given';
  return world;
}

function npcOf(world: World, id: string): NpcState {
  return must(world.npcs.find((npc: NpcState): boolean => npc.def.id === id), id);
}

function newsBearers(world: World): string[] {
  return world.npcs.filter((npc: NpcState): boolean => hasNews(world, npc.def)).map((npc: NpcState): string => npc.def.id);
}

function pinOf(world: World, id: string): QuestPin {
  return { kind: 'npc', npcId: npcOf(world, id).id };
}

function talkersMarked(world: World): QuestPin[] {
  return TALKERS.map((id: string): QuestPin => pinOf(world, id));
}

void test('while a step of the road points at a way out, that way out is the only thing marked, though people beside it have news', (): void => {
  assert.ok(ROAD.length > 1);
  for (const quest of ROAD) {
    const world: World = atTheFire(quest.id);
    assert.deepEqual(newsBearers(world), TALKERS, quest.id);
    const target: ObjectiveTarget = must(objectiveTarget(world), quest.id);
    assert.equal(target.quest.id, quest.id);
    assert.equal(target.kind, 'exit', quest.id);
    assert.deepEqual(questPins(world), [WAY_OUT], quest.id);
  }
});

void test('a road that points at anything but a way out, or at nothing, leaves people with news marked', (): void => {
  const world: World = atTheFire('road_storm');
  const road: ObjectiveTarget = must(objectiveTarget(world), 'the road');
  for (const kind of ['waypoint', 'spot'] as const) assert.deepEqual(questPins(world, { ...road, kind }), talkersMarked(world), kind);
  assert.deepEqual(questPins(world, null), talkersMarked(world));
});

void test('a goal off the road that points at a way out leaves people with news marked beside it', (): void => {
  const world: World = withoutGlitches(worldIn(SHIPPED, HIDEOUT, 3));
  world.player.quests = { out_of_the_mist: 1, the_first_taker: 0 };
  world.player.flags['warden_met'] = 'owed';
  assert.equal(objectiveTarget(world)?.kind, 'exit');
  assert.deepEqual(questPins(world), [pinOf(world, GUIDE), WAY_OUT]);
});

void test('while the goal is a person to talk to, the road that waits behind it hides nobody and marks no way out', (): void => {
  const world: World = atTheFire(LESSON);
  world.player.quests['road_storm'] = 0;
  const target: ObjectiveTarget = must(objectiveTarget(world), 'the lesson');
  assert.equal(target.quest.id, LESSON);
  assert.equal(target.kind, 'person');
  assert.deepEqual(questPins(world), talkersMarked(world));
});

void test('the person who leads a scene stays marked on the road, and nobody else does', (): void => {
  const world: World = atTheFire('road_storm');
  const def: SceneDef = must(zoneOf(CONTENT, HALL).scenes[0], 'a scene');
  world.scene = { def, phase: 'lead', momentId: null, elapsed: 0, missed: 0, wardId: null, npcId: npcOf(world, GUIDE).id, placement: null };
  assert.deepEqual(questPins(world), [pinOf(world, GUIDE)]);
  world.scene.phase = 'through';
  assert.deepEqual(questPins(world), [WAY_OUT]);
});
