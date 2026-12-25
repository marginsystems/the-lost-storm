import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standAt } from '../../test/moment-support.ts';
import { must, withoutGlitches, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ObjectiveDef, QuestDef } from '../content/types.ts';
import type { QuestMark } from './map-marks.ts';
import { questMarks } from './map-marks.ts';
import { clearMoments, forceStrike } from './moments.ts';
import type { ObjectiveTarget } from './objective.ts';
import { askedZones, createFrameTargets, nextAction, objectiveTarget, pursuedQuests, questTarget, writtenLine } from './objective.ts';
import { questPins } from './quest-pins.ts';
import { activeQuests, currentObjective } from './quests.ts';
import type { World } from './types.ts';
import { enterZone } from './zones.ts';

const CONTENT: Content = loadContent();
const HALL: string = 'hall_of_time';
const HIDEOUT: string = 'hideout';
const CALM: string = 'the_search';
const LESSON: string = 'wardens_lesson';
const ROAD: readonly string[] = [...CONTENT.quests.values()].filter((quest: QuestDef): boolean => quest.toward !== undefined).map((quest: QuestDef): string => quest.id);
const TOLD: Readonly<Record<string, string>> = { first_moment: 'cleared', camp: 'reached', warden_met: 'met' };
const STORM_OVER: Readonly<Record<string, string>> = { keeper_defeated: 'defeated', loom_defeated: 'defeated', warden_returned: 'returned', seeker_stand: 'stood', seeker_defeated: 'defeated' };

interface Moment {
  readonly zone: string;
  readonly level: number;
  readonly open: Readonly<Record<string, number>>;
  readonly flags?: Readonly<Record<string, string>>;
}

function at(moment: Moment): World {
  const world: World = withoutGlitches(worldIn(CONTENT, moment.zone, 3));
  world.player.level = moment.level;
  world.player.quests = { ...Object.fromEntries([...CONTENT.quests.values()].map((quest: QuestDef): [string, number] => [quest.id, quest.objectives.length])), ...moment.open };
  Object.assign(world.player.flags, TOLD, moment.flags ?? {});
  clearMoments(world);
  return world;
}

function ids(quests: readonly QuestDef[]): string[] {
  return quests.map((quest: QuestDef): string => quest.id);
}

function lineOf(world: World, id: string): string {
  const quest: QuestDef = must(CONTENT.quests.get(id), id);
  const step: ObjectiveDef = must(currentObjective(world, quest), `the open step of ${id}`);
  return nextAction(questTarget(world, quest), writtenLine(world, step));
}

function wayTo(world: World, zone: string): string {
  const target: ObjectiveTarget = must(objectiveTarget(world), 'a goal');
  assert.deepEqual(createFrameTargets().objective(world), target);
  if (target.kind === 'waypoint') return `${target.quest.id} by waypoint to ${target.name}`;
  assert.equal(target.kind, 'exit');
  assert.equal(world.zone.exits.find((exit): boolean => exit.x === target.pos.x && exit.z === target.pos.z)?.to, zone);
  return `${target.quest.id} on foot`;
}

void test('away from the Hideout the lesson waits behind any step that has a place to go', (): void => {
  for (const [zone, open] of [[HALL, { road_storm: 0 }], [HALL, { road_sight: 4 }], ['keepers_gate', { the_gate: 0 }], ['under_hall', { the_bottom: 0 }]] as const) {
    const [other] = Object.keys(open);
    const world: World = at({ zone, level: 8, open: { [LESSON]: 0, ...open }, flags: zone === 'under_hall' ? { keeper_defeated: 'defeated' } : {} });
    assert.deepEqual(ids(activeQuests(world)), [LESSON, other], zone);
    assert.deepEqual(ids(pursuedQuests(world)), [other], zone);
    assert.equal(objectiveTarget(world)?.quest.id, other, zone);
    assert.equal(createFrameTargets().objective(world)?.quest.id, other, zone);
    assert.deepEqual(questMarks(world).map((mark: QuestMark): string => mark.quest), [other], zone);
  }
});

void test('in the Hideout the lesson counts alone, and every step of the road waits for it', (): void => {
  for (const road of ROAD) {
    const world: World = at({ zone: HIDEOUT, level: 2, open: { [LESSON]: 0, [road]: 0 } });
    assert.deepEqual(ids(activeQuests(world)), [LESSON, road], road);
    assert.deepEqual(ids(pursuedQuests(world)), [LESSON], road);
    assert.equal(lineOf(world, LESSON), 'Talk to the Warden Guide');
    world.player.quests[LESSON] = 1;
    assert.deepEqual(ids(pursuedQuests(world)), [road], road);
  }
});

void test('the road waits only for an earlier quest whose goal is right here, never for a later one', (): void => {
  const first: World = at({ zone: HALL, level: 2, open: { the_first_taker: 0, road_storm: 0 } });
  assert.deepEqual(ids(pursuedQuests(first)), ['the_first_taker']);
  delete first.player.flags['first_moment'];
  assert.equal(objectiveTarget(first), null);
  assert.deepEqual(ids(pursuedQuests(first)), ['the_first_taker']);
  const elsewhere: World = at({ zone: HIDEOUT, level: 2, open: { the_first_taker: 0, road_storm: 0 } });
  assert.deepEqual(ids(pursuedQuests(elsewhere)), ['the_first_taker', 'road_storm']);
  const later: World = at({ zone: HIDEOUT, level: 2, open: { road_storm: 0, the_count: 1 }, flags: { ledger_keeper_defeated: 'defeated', reeve_freed: 'freed' } });
  enterZone(later, zoneOf(CONTENT, HIDEOUT), { type: 'exit', exit: 'west' });
  assert.deepEqual(questMarks(later).map((mark: QuestMark): string => `${mark.quest} ${mark.here ? 'here' : 'out'}`), ['road_storm out', 'the_count here']);
  assert.deepEqual(ids(pursuedQuests(later)), ['road_storm', 'the_count']);
});

void test('a quest that is no road step stays listed beside the lesson', (): void => {
  const world: World = at({ zone: HIDEOUT, level: 12, open: { [LESSON]: 0, the_bottom: 0 }, flags: { keeper_defeated: 'defeated' } });
  assert.deepEqual(ids(pursuedQuests(world)), [LESSON, 'the_bottom']);
});

void test('a step asks for a place only while the hero is somewhere else, and one that just keeps out of a place asks for none', (): void => {
  const step: ObjectiveDef = must(CONTENT.quests.get(LESSON)?.objectives[0], 'the lesson');
  const shy: ObjectiveDef = { ...step, when: [{ type: 'zone', is: HIDEOUT, not: true }] };
  const hall: World = at({ zone: HALL, level: 2, open: {} });
  const hideout: World = at({ zone: HIDEOUT, level: 2, open: {} });
  assert.deepEqual([askedZones(hall, step), askedZones(hideout, step)], [[HIDEOUT], []]);
  assert.deepEqual([askedZones(hall, shy), askedZones(hideout, shy)], [[], []]);
});

void test('with nothing else to do the open lesson leads back to the Hideout, on the ground, on the map and in words', (): void => {
  const world: World = at({ zone: HALL, level: 22, open: { [LESSON]: 0 } });
  assert.equal(wayTo(world, HIDEOUT), `${LESSON} on foot`);
  assert.deepEqual(questPins(world), [{ kind: 'exit', exit: 'east' }]);
  const exit = must(world.zone.exits.find((way): boolean => way.to === HIDEOUT), 'the way back');
  assert.deepEqual(questMarks(world), [{ quest: LESSON, pos: { x: exit.x, z: exit.z }, here: false }]);
  assert.equal(lineOf(world, LESSON), 'Go to the Hideout');
});

void test('while the gate waits for a level the hero stays in the Hall, between two strikes as well as during one', (): void => {
  const world: World = at({ zone: HALL, level: 7, open: { [LESSON]: 0, the_gate: 0 } });
  assert.deepEqual(ids(pursuedQuests(world)), ['the_gate']);
  assert.equal(objectiveTarget(world), null);
  assert.deepEqual(questPins(world), []);
  standAt(world, { x: 14, z: 30 });
  must(forceStrike(world, { x: 40, z: 30 }, 'campfire'), 'a strike');
  assert.equal(objectiveTarget(world)?.quest.id, 'the_gate');
});

void test('a step that asks for the Warden at the fire leads to the Hideout, though he only comes once the lesson is given', (): void => {
  const open: Readonly<Record<string, number>> = { the_storm: 5, a_way_out: 0 };
  const untaught: World = at({ zone: CALM, level: 45, open: { ...open, [LESSON]: 0 }, flags: STORM_OVER });
  const taught: World = at({ zone: CALM, level: 45, open, flags: { ...STORM_OVER, fire_lesson: 'given' } });
  for (const world of [untaught, taught]) world.player.waypoints = [HIDEOUT];
  assert.equal(questTarget(untaught, must(CONTENT.quests.get('the_storm'), 'the storm')), null);
  assert.equal(wayTo(untaught, HIDEOUT), `${LESSON} by waypoint to The Hideout`);
  assert.equal(wayTo(taught, HIDEOUT), 'the_storm by waypoint to The Hideout');
});
