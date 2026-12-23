import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import { loadHints } from './content/hints.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { createHintState, HINTS, stepHints } from './hints.ts';
import type { HintInput, HintState } from './hints.ts';
import type { World } from './world/types.ts';

const SHOWN: HintInput = { enabled: true, events: [], open: new Set(), onScreen: true };
const HELD: HintInput = { ...SHOWN, onScreen: false };

void test('the time a hint waits behind a banner does not count, so a tip is never put away before it was on screen', (): void => {
  const world: World = worldIn(loadContent(), 'hall_of_time', 1);
  const defs: HintsDef = loadHints(world.content);
  world.monsters = [];
  world.player.skillPoints = 0;
  const free: number = world.player.inventory.indexOf(null);
  world.player.inventory[free] = { uid: 900, base: 'rusted_blade', rarity: 'common', level: 1, affixes: [], ledger: null };
  const tip: HintDef = must(defs.hints.find((hint: HintDef): boolean => hint.id === 'inventory'), 'the inventory tip');
  assert.equal(tip.whenIgnored, 'passes');
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => id !== tip.id));
  stepHints(defs, world, state, HELD);
  assert.equal(state.active, tip.id);
  world.time += HINTS.maxShowSeconds * 3;
  assert.deepEqual(stepHints(defs, world, state, HELD), []);
  assert.ok(!state.seen.has(tip.id));
  world.time += HINTS.maxShowSeconds / 2;
  assert.deepEqual(stepHints(defs, world, state, SHOWN), []);
  world.time += HINTS.maxShowSeconds / 2;
  assert.equal(stepHints(defs, world, state, SHOWN)[0]?.type, 'hide');
  assert.ok(state.seen.has(tip.id));
});
