import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillTreeNodeDef } from '../content/types.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { armedFlag } from '../save-arm.ts';
import { allocateNode, refreshPlayer } from './character.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import type { ItemInstance, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const CROSSBOW_ROOT: string = 'wind_ghost_wave';
const BLADE_PATH: string = 'blade';
const WIND_JOIN: string = 'wind_1';
const CROSSBOW_NEAR_BLADE: string = 'shadow_veil';

function holdingBlade(): World {
  const world: World = createWorld(content, { seed: 4, save: null });
  world.player.equipped.weapon = must(generateItem(content, createRng(90), 90, 1, 'rusted_blade', 'common'), 'a rusted blade');
  world.player.skillPoints = 2;
  refreshPlayer(world);
  world.events = [];
  return world;
}

function bagged(world: World, base: string): boolean {
  return world.player.inventory.some((item: ItemInstance | null): boolean => item?.base === base);
}

function armedEvents(events: readonly WorldEvent[]): readonly WorldEvent[] {
  return events.filter((event: WorldEvent): boolean => event.type === 'armed');
}

void test('taking the first crossbow place puts a crossbow in the hand of a hero whose weapon no place needs, and says so once', (): void => {
  const world: World = holdingBlade();
  allocateNode(world, CROSSBOW_ROOT);
  assert.ok(world.player.allocated.includes(CROSSBOW_ROOT));
  assert.equal(world.player.equipped.weapon?.base, 'hand_crossbow');
  assert.equal(world.player.wielding, 'crossbow');
  assert.ok(bagged(world, 'rusted_blade'));
  assert.equal(world.player.flags[armedFlag('crossbow')], 'hand');
  assert.deepEqual(armedEvents(stepWorld(world, [], 0.01)), [{ type: 'armed', group: 'crossbow', base: 'hand_crossbow', where: 'hand' }]);
  assert.deepEqual(armedEvents(stepWorld(world, [], 0.01)), []);
});

void test('a hero whose weapon another taken place needs keeps it, and the crossbow is laid in the bag', (): void => {
  const world: World = holdingBlade();
  world.player.allocated = [...content.skillTree.filter((node: SkillTreeNodeDef): boolean => node.path === BLADE_PATH).map((node: SkillTreeNodeDef): string => node.id), WIND_JOIN];
  allocateNode(world, CROSSBOW_NEAR_BLADE);
  assert.ok(world.player.allocated.includes(CROSSBOW_NEAR_BLADE));
  assert.equal(world.player.equipped.weapon?.base, 'rusted_blade');
  assert.ok(bagged(world, 'hand_crossbow'));
  assert.equal(world.player.flags[armedFlag('crossbow')], 'bag');
});

void test('a hero who already owns a crossbow, or was armed once, is laid nothing more', (): void => {
  const owning: World = holdingBlade();
  owning.player.inventory[0] = must(generateItem(content, createRng(91), 91, 1, 'worn_crossbow', 'common'), 'a worn crossbow');
  allocateNode(owning, CROSSBOW_ROOT);
  assert.equal(owning.player.equipped.weapon?.base, 'rusted_blade');
  assert.equal(owning.player.flags[armedFlag('crossbow')], undefined);
  const told: World = holdingBlade();
  told.player.flags[armedFlag('crossbow')] = 'bag';
  allocateNode(told, CROSSBOW_ROOT);
  assert.equal(told.player.equipped.weapon?.base, 'rusted_blade');
  assert.ok(!bagged(told, 'hand_crossbow'));
});
