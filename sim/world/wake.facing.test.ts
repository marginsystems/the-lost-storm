import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, ZoneExit } from '../content/types.ts';
import { createWorld } from './create.ts';
import type { World } from './types.ts';
import { WAKE_FACING } from './wake.ts';
import { travelThrough } from './zones.ts';

const content: Content = loadContent();

void test('a hero who first enters the mist from the Hall wakes lying the way a new hero does, so the opening shot frames him the same', (): void => {
  const world: World = createWorld(content, { seed: 5, save: null });
  assert.notEqual(world.zone.id, 'between');
  world.player.facing = 0.4;
  const mist: ZoneExit = must(world.zone.exits.find((exit: ZoneExit): boolean => exit.id === 'mist'), 'the way into the mist');
  world.player.visited = world.player.visited.filter((zone: string): boolean => zone !== 'between');
  travelThrough(world, mist);
  assert.equal(world.zone.id, 'between');
  assert.notEqual(world.wake, null);
  assert.equal(world.player.facing, WAKE_FACING);
  assert.ok(Math.abs(world.heading.x) < 1e-9 && Math.abs(world.heading.z + 1) < 1e-9);
});
