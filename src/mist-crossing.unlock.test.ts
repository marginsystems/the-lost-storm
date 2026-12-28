import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../sim/content/content.ts';
import { createWorld } from '../sim/world/create.ts';
import { setFlags } from '../sim/world/story.ts';
import type { World } from '../sim/world/types.ts';
import { mistUnlocked, openMistWay } from './mist-crossing.ts';

void test('the opening only schedules the Hall when the way opens, after either journal choice and the weapon', (): void => {
  const content = loadContent();
  for (const opening of ['read', 'walked_on']) {
    const world: World = createWorld(content, { seed: 1, opening: true, save: null });
    assert.equal(openMistWay(world), false);
    setFlags(world, { opening });
    assert.equal(mistUnlocked(world, world.events), false);
    world.events = [];
    setFlags(world, { first_blade: 'found' });
    assert.equal(openMistWay(world), true);
    assert.equal(mistUnlocked(world, world.events), true);
    world.events = [];
    setFlags(world, { unrelated: 'changed' });
    assert.equal(mistUnlocked(world, world.events), false);
  }
});
