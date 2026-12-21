import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintsDef } from './content/hints.ts';
import { createHintState, stepHints } from './hints.ts';
import type { HintChange, HintInput, HintState } from './hints.ts';
import type { World } from './world/types.ts';
import { worldIn } from '../test/support.ts';

void test('the level 1 skill point lesson gives way to the low life flask lesson and comes back without being used up', (): void => {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const defs: HintsDef = loadHints(world.content);
  const state: HintState = createHintState(['move', 'attack']);
  const input: HintInput = { enabled: true, events: [], open: new Set() };
  world.player.skillPoints = 1;
  stepHints(defs, world, state, input);
  assert.equal(state.active, 'skill_point');
  world.player.life = world.player.maxLife * 0.2;
  const changes: HintChange[] = stepHints(defs, world, state, input);
  assert.deepEqual(changes.map((change: HintChange): string => `${change.type}:${change.hint.id}`), ['hide:skill_point']);
  stepHints(defs, world, state, input);
  assert.equal(state.active, 'low_life');
  assert.ok(!state.seen.has('skill_point'));
  state.seen.add('low_life');
  state.active = null;
  stepHints(defs, world, state, input);
  assert.equal(state.active, 'skill_point');
});
