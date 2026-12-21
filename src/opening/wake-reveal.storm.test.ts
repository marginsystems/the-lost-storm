import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { arrivalColour, stormOver, WAKE_MIST, WAKE_VEIL } from './wake-reveal.ts';

void test('the storm holds over the mist for the whole first visit and never fades to white', (): void => {
  const world: World = createWorld(loadContent(), { seed: 18, save: null, opening: true });
  assert.equal(stormOver(world), 1);
  assert.equal(arrivalColour(world), WAKE_VEIL);
  world.wake = null;
  world.time += WAKE_MIST.hold + WAKE_MIST.fade * 10;
  assert.equal(stormOver(world), 1);
  world.player.flags['first_choice'] = 'took_journal';
  world.player.flags['opening'] = 'read';
  assert.equal(stormOver(world), 1);
});

void test('the later visit after the flash keeps the white mist', (): void => {
  const world: World = createWorld(loadContent(), { seed: 18, save: null, opening: true });
  world.player.flags['next_count'] = 'flashed';
  assert.equal(stormOver(world), 0);
  assert.equal(arrivalColour(world), world.zone.ambience.background);
});
