import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { loadHints } from './content/hints.ts';
import type { Content } from './content/types.ts';
import type { HintChange, HintState } from './hints.ts';
import { createHintState, stepHints } from './hints.ts';
import { dropOnGround } from './world/ground.ts';
import { rollDrop } from './world/loot.ts';
import type { GroundItem, World } from './world/types.ts';

const content: Content = loadContent();
const defs: HintsDef = loadHints(content);

function shownFor(find: string | null): readonly string[] {
  const world: World = worldIn(content, content.world.town, 1);
  world.player.skillPoints = 0;
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => id !== 'loot'));
  const item = must(rollDrop(world, 1, 'common', { kind: 'find', find: 'test', zone: world.zone.id }), 'a drop');
  const ground: GroundItem = dropOnGround(world, world.player.pos, { kind: 'item', item });
  world.ground = [{ ...ground, find }];
  return stepHints(defs, world, state, { events: [], open: new Set<never>(), enabled: true }).map((change: HintChange): string => change.hint.id);
}

void test('a find in the world already says what to do on its own label, so only a common drop brings the pick-up hint', (): void => {
  assert.deepEqual(shownFor('journal'), []);
  assert.deepEqual(shownFor(null), ['loot']);
});
