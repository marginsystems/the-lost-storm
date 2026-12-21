import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { wakeLength } from '../../sim/world/wake.ts';
import { firstWake, WAKE_MIST, wakeAirAfter } from './wake-reveal.ts';

void test('the wake reveal is reserved for the first wake before the journal', (): void => {
  const world: World = createWorld(loadContent(), { seed: 18, save: null, opening: true });
  const wake = world.wake;
  assert.ok(wake !== null);
  assert.equal(firstWake(world), true);
  assert.ok(wakeLength(wake.plan) < 3.6);
  world.player.flags['next_count'] = 'flashed';
  assert.equal(firstWake(world), false);
  delete world.player.flags['next_count'];
  world.wake = null;
  assert.equal(firstWake(world), false);
});

void test('the clearing of the wake holds for the first steps and then lets the mist close in', (): void => {
  assert.equal(wakeAirAfter(0), 1);
  assert.equal(wakeAirAfter(WAKE_MIST.hold), 1);
  assert.equal(wakeAirAfter(WAKE_MIST.hold + WAKE_MIST.fade / 2), 0.5);
  assert.equal(wakeAirAfter(WAKE_MIST.hold + WAKE_MIST.fade), 0);
});
