import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ActDef, AtlasRoad, Condition, Content, ZoneDef, ZoneExit } from '../content/types.ts';
import { roadState } from './atlas.ts';
import { createWorld } from './create.ts';
import { exitAllowed, exitHidesShut, exitNeeds, exitShown, exitUnder } from './exits.ts';
import { stepWorld } from './step.ts';
import type { World } from './types.ts';
import { enterZone, travelThrough } from './zones.ts';

const content: Content = loadContent();
const HALL: string = 'hall_of_time';
const WALK = { step: 1 / 30, seconds: 6 } as const;

function exitOf(zone: ZoneDef, id: string): ZoneExit {
  return must(zone.exits.find((exit: ZoneExit): boolean => exit.id === id), id);
}

function inTheHall(...been: readonly string[]): World {
  const world: World = createWorld(content, { seed: 9, save: null, opening: true });
  world.player.visited.push(...been);
  enterZone(world, zoneOf(content, HALL), { type: 'exit', exit: 'mist' });
  return world;
}

function sentThrough(world: World, exit: ZoneExit): string {
  for (let time: number = 0; time < WALK.seconds && world.zone.id === HALL; time += WALK.step) stepWorld(world, [{ type: 'travel', exit: exit.id }], WALK.step);
  return world.zone.id;
}

void test('a new hero in the Hall finds no way back into the mist, and an order to take it is refused', (): void => {
  const world: World = inTheHall();
  const mist: ZoneExit = exitOf(world.zone, 'mist');
  assert.equal(exitAllowed(world, mist), false);
  assert.equal(exitShown(world, mist), false);
  assert.equal(exitUnder(world, mist), null);
  assert.equal(sentThrough(world, mist), HALL);
});

void test('the mist opens again for a hero who has reached the shelter', (): void => {
  const world: World = inTheHall('hideout');
  const mist: ZoneExit = exitOf(world.zone, 'mist');
  assert.equal(exitAllowed(world, mist), true);
  assert.equal(exitShown(world, mist), true);
  assert.equal(exitUnder(world, mist)?.id, 'mist');
  assert.equal(sentThrough(world, mist), 'between');
});

void test('the way to the shelter is open to a new hero, and the way out of the mist still leads into the Hall', (): void => {
  const world: World = inTheHall();
  assert.equal(exitShown(world, exitOf(world.zone, 'east')), true);
  assert.equal(exitAllowed(world, exitOf(world.zone, 'east')), true);
  enterZone(world, zoneOf(content, 'between'), { type: 'start' });
  travelThrough(world, exitOf(world.zone, 'into_the_hall'));
  assert.equal(world.zone.id, HALL);
});

void test('only the ways into a place that keeps its way back shut carry its conditions', (): void => {
  const between: ZoneDef = zoneOf(content, 'between');
  const wayBack: readonly Condition[] = must(between.void, 'the mist').wayBack;
  assert.ok(wayBack.length > 0);
  for (const zone of content.zones.values()) {
    for (const exit of zone.exits) {
      const guarded: boolean = exit.to === between.id;
      assert.deepEqual(exitNeeds(content, exit), guarded ? [...exit.requires, ...wayBack] : exit.requires, `${zone.id}.${exit.id}`);
      assert.equal(exitHidesShut(content, exit), guarded || exit.hiddenWhenLocked, `${zone.id}.${exit.id}`);
    }
  }
});

void test('the road out of the mist stays drawn on the world map while the way back is shut', (): void => {
  const roads: readonly AtlasRoad[] = content.world.acts.flatMap((act: ActDef): readonly AtlasRoad[] => act.atlas.roads);
  const road: AtlasRoad = must(roads.find((entry: AtlasRoad): boolean => [entry.from, entry.to].includes('between') && [entry.from, entry.to].includes(HALL)), 'the road out of the mist');
  const world: World = inTheHall();
  assert.equal(roadState(world, road), 'locked');
  world.player.flags = { ...world.player.flags, opening: 'walked_on', first_blade: 'found' };
  assert.equal(roadState(world, road), 'open');
});
