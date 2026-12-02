import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { armedFlag } from '../save-arm.ts';
import { allocateNode, refreshPlayer } from './character.ts';
import { createWorld } from './create.ts';
import type { ItemInstance, World } from './types.ts';

const content: Content = loadContent();

void test('a crossbow set aside for a duel kit counts as owned, so no second one is laid', (): void => {
  const world: World = createWorld(content, { seed: 4, save: null });
  const own: ItemInstance = must(generateItem(content, createRng(92), 92, 1, 'worn_crossbow', 'common'), 'a worn crossbow');
  world.setAside = { ...world.player.equipped, weapon: own };
  world.player.equipped.weapon = must(generateItem(content, createRng(93), 93, 1, 'rusted_blade', 'common'), 'a rusted blade');
  world.player.skillPoints = 2;
  refreshPlayer(world);
  allocateNode(world, 'wind_ghost_wave');
  assert.equal(world.player.flags[armedFlag('crossbow')], undefined);
  assert.ok(!world.player.inventory.some((item: ItemInstance | null): boolean => item?.base === 'hand_crossbow'));
});
