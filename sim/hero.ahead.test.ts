import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE } from './appearance.ts';
import type { HeroAppearance } from './appearance.ts';
import { loadContent } from './content/content.ts';
import type { Content } from './content/types.ts';
import { chooseAhead } from './hero.ts';
import { createWorld } from './world/create.ts';
import { stepWorld } from './world/step.ts';
import type { Command, World } from './world/types.ts';

const content: Content = loadContent();
const LOOK: HeroAppearance = { ...DEFAULT_APPEARANCE, hairStyle: 1, skinTone: 2 };

function fresh(): World {
  return createWorld(content, { seed: 3, save: null, opening: true, hero: 'man' });
}

void test('a hero chosen in the lobby stands in the world before the first step, and the step that follows keeps the very same look', (): void => {
  const world: World = fresh();
  const queue: readonly Command[] = [{ type: 'advance' }, { type: 'hero', hero: 'woman', appearance: LOOK }];
  assert.equal(chooseAhead(world, queue), true);
  assert.equal(world.player.hero, 'woman');
  const stood: HeroAppearance | undefined = world.player.appearance;
  assert.equal(stood?.skinTone, 2);
  stepWorld(world, queue, 0);
  assert.equal(world.player.hero, 'woman');
  assert.equal(world.player.appearance, stood);
});

void test('a queue with no choice in it, or a choice that is no longer open, changes nothing ahead', (): void => {
  const world: World = fresh();
  assert.equal(chooseAhead(world, [{ type: 'advance' }]), false);
  world.player.level = 4;
  assert.equal(chooseAhead(world, [{ type: 'hero', hero: 'woman', appearance: LOOK }]), false);
  assert.equal(world.player.hero, 'man');
});
