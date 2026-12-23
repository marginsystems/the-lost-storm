import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import { createWorld } from './create.ts';
import { hintShown } from './hud.ts';
import type { World } from './types.ts';

void test('a hint waits while the hero stands at an open desk, and returns when it closes', (): void => {
  const world: World = createWorld(loadContent(), { seed: 3, save: null });
  assert.equal(hintShown(world), true);
  world.service = { kind: 'vendor', owner: 'trader', anchor: { x: 0, z: 0 } };
  assert.equal(hintShown(world), false);
  world.service = null;
  assert.equal(hintShown(world), true);
});
