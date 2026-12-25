import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { open } from './body-walk.ts';

const content: Content = loadContent();

void test('the walk marks a place as visited when a way asks for it, once', (): void => {
  const world: World = createWorld(content, { seed: 7, save: null, opening: true });
  assert.equal(world.player.visited.includes('hideout'), false);
  assert.equal(open(world, { type: 'visited', zone: 'hideout', not: false }), true);
  assert.equal(open(world, { type: 'visited', zone: 'hideout', not: false }), true);
  assert.equal(world.player.visited.filter((zone: string): boolean => zone === 'hideout').length, 1);
});
