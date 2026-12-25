import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, NpcDef } from '../content/types.ts';
import { awaitedPeople } from './awaited.ts';
import { createWorld } from './create.ts';
import type { World } from './types.ts';
import { enterZone } from './zones.ts';

const content: Content = loadContent();

function standingIn(zone: string, prepare: (world: World) => void = (): void => undefined): World {
  const world: World = createWorld(content, { seed: 7, save: null });
  prepare(world);
  enterZone(world, must(content.zones.get(zone), zone), { type: 'start' });
  return world;
}

function awaited(world: World): string[] {
  return awaitedPeople(world).map((def: NpcDef): string => def.id);
}

void test('a new hero in the Hall of Time still has the Warden to meet', (): void => {
  assert.deepEqual(awaited(standingIn('hall_of_time')), ['warden_guide']);
});

void test('the people of an area can be asked for before the hero is in it', (): void => {
  const world: World = standingIn('between');
  assert.deepEqual(awaitedPeople(world, must(content.zones.get('hall_of_time'), 'hall_of_time')).map((def: NpcDef): string => def.id), ['warden_guide']);
});

void test('a Warden already met is not waited for', (): void => {
  const world: World = standingIn('hall_of_time', (made: World): void => {
    made.player.flags['warden_met'] = 'met';
  });
  assert.deepEqual(awaited(world), []);
});

void test('someone who comes once a boss falls is waited for from the start of the visit', (): void => {
  assert.deepEqual(awaited(standingIn('under_hall')), ['warden_below']);
});

void test('a person who already stands in the zone is not waited for', (): void => {
  const world: World = standingIn('hideout');
  const here: readonly string[] = world.npcs.map((npc): string => npc.def.id);
  assert.ok(here.length > 0);
  for (const id of awaited(world)) assert.ok(!here.includes(id), id);
});
