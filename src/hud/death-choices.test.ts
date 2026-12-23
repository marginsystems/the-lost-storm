import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { townZone } from '../../sim/world/zones.ts';
import { choiceOffered } from './death-choices.ts';

const content: Content = loadContent();

void test('the camp is offered as a way back only once the hero has been there', (): void => {
  const world: World = createWorld(content, { seed: 11, save: null });
  assert.equal(world.player.visited.includes(townZone(content).id), false);
  assert.equal(choiceOffered(world, 'checkpoint'), true);
  assert.equal(choiceOffered(world, 'town'), false);
  world.player.visited.push(townZone(content).id);
  assert.equal(choiceOffered(world, 'town'), true);
});
