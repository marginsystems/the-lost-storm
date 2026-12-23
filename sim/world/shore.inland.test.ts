import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { fromShore, metresInland } from './shore.ts';
import { stepWorld } from './step.ts';
import type { World } from './types.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;

function ashore(): World {
  const world: World = worldIn(content, 'between', 3);
  world.wake = null;
  world.heading = { x: 1, z: 0 };
  world.player.flags['opening'] = 'read';
  stepWorld(world, [], DT);
  return world;
}

void test('the way inland is counted from the waterline, below zero while the hero is still in the sea', (): void => {
  const world: World = ashore();
  const shore = must(world.shore, 'shore');
  for (const inland of [-4, 0, 9]) {
    world.player.pos = fromShore(shore, { x: 3, z: inland });
    assert.ok(Math.abs(must(metresInland(world), 'inland') - inland) < 1e-9);
  }
});

void test('there is no way inland before the shore has risen', (): void => {
  const world: World = worldIn(content, 'between', 3);
  assert.equal(world.shore, null);
  assert.equal(metresInland(world), null);
});
