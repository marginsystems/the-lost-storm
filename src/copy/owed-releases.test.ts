import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command } from '../../sim/world/command-types.ts';
import type { OwedReleases } from './owed-releases.ts';
import { createOwedReleases } from './owed-releases.ts';

const UP: Command = { type: 'hold', slot: 2, down: false };
const DOWN: Command = { type: 'hold', slot: 2, down: true };
const STOP: Command = { type: 'stop' };
const WALK: Command = { type: 'walk', held: true, dest: { x: 1, z: 1 } };

void test('a release that could not be sent is owed until it is sent', (): void => {
  const releases: OwedReleases = createOwedReleases();
  releases.tried(UP, null);
  releases.tried(STOP, null);
  assert.deepEqual(releases.owed(), [UP, STOP]);
  releases.tried(UP, 4);
  releases.tried(STOP, 5);
  assert.deepEqual(releases.owed(), []);
});

void test('a release the server never answered is owed again after a change of route, an answered one is not', (): void => {
  const releases: OwedReleases = createOwedReleases();
  releases.tried(UP, 4);
  releases.tried(STOP, 5);
  releases.heard(4);
  releases.rerouted();
  assert.deepEqual(releases.owed(), [STOP]);
  releases.clear();
  assert.deepEqual(releases.owed(), []);
});

void test('pressing the skill again or walking on cancels what was owed', (): void => {
  const releases: OwedReleases = createOwedReleases();
  releases.tried(UP, null);
  releases.tried(STOP, null);
  releases.tried(DOWN, null);
  releases.tried(WALK, null);
  assert.deepEqual(releases.owed(), [STOP]);
  releases.tried(WALK, 6);
  assert.deepEqual(releases.owed(), []);
});
