import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneDef, ZoneExit } from '../content/types.ts';
import { stepWorld } from './step.ts';
import { setFlags } from './story.ts';
import type { World, WorldEvent } from './types.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');
const FROM_FIRE: ZoneExit = must(HALL.exits.find((exit: ZoneExit): boolean => exit.to === CONTENT.world.town), 'the way in from the fire');
const DT: number = 1 / 60;
const LINE = 'warden_guide_hall';

function back(level: number, taught: boolean): World {
  const world: World = worldIn(CONTENT, HALL.id, 3);
  setFlags(world, { first_moment: 'cleared', camp: 'reached', ...(taught ? { fire_lesson: 'given' } : {}) });
  world.player.level = level;
  world.player.pos = { x: FROM_FIRE.arrival.x, z: FROM_FIRE.arrival.z };
  return world;
}

function heard(world: World): string[] {
  return stepWorld(world, [], DT).flatMap((event: WorldEvent): string[] => (event.type === 'bark' ? [event.line.id] : []));
}

void test('a hero back from the fire is told once where to grow strong enough for the gate', (): void => {
  const world: World = back(2, true);
  assert.deepEqual(heard(world), [LINE]);
  assert.deepEqual(heard(world), []);
});

void test('the line waits for the lesson and is never spoken to a hero the gate already opens for', (): void => {
  assert.deepEqual(heard(back(2, false)), []);
  assert.deepEqual(heard(back(8, true)), []);
});
