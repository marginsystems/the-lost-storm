import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { createWorld } from './create.ts';
import { hudBegun, metOthers } from './hud.ts';
import type { World } from './types.ts';

const content: Content = loadContent();

function newHero(): World {
  return createWorld(content, { seed: 2, save: null, opening: true });
}

void test('a hero alone on the first shore has met nobody, even with the first things in hand', (): void => {
  const world: World = newHero();
  assert.equal(metOthers(world), false);
  world.player.gold = 14;
  world.player.xp = 5;
  assert.equal(hudBegun(world), true);
  assert.equal(metOthers(world), false);
});

void test('the second place a hero reaches has people in it', (): void => {
  const world: World = newHero();
  world.player.visited.push('hideout');
  assert.equal(metOthers(world), true);
});

void test('a hero who has gained a level is never cut off from the others', (): void => {
  const world: World = newHero();
  world.player.level = 2;
  assert.equal(metOthers(world), true);
});
