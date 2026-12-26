import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { equipFromInventory, unequip } from './character.ts';
import { startSkill } from './skills.ts';
import { stepWorld } from './step.ts';
import type { ItemInstance } from './types.ts';

const weapon: ItemInstance = { uid: 1000, base: 'iron_maul', rarity: 'rare', affixes: [], ledger: null, level: 20 };

void test('changing weapons cannot carry a previous main attack through windup or a pending turn', (): void => {
  const world = shapeArena(['cleave']);
  const player = world.player;
  player.inventory[0] = weapon;
  faceAt(player, offset(1, 0));
  startSkill(world, player, shapeSkill('cleave'), { x: 1, z: 0 }, 0);
  const action = must(player.action, 'attack');
  assert.equal(action.phase, 'windup');
  equipFromInventory(world, -1);
  assert.equal(action.phase, 'windup');
  equipFromInventory(world, 0);
  assert.equal(player.equipped.weapon, weapon);
  assert.equal(action.phase, 'recovery');
  assert.equal(player.combo, null);
  player.action = null;
  player.pivot = { slot: 0, skill: shapeSkill('cleave'), at: offset(-1, 0) };
  unequip(world, 'weapon');
  assert.equal(player.pivot, null);
});

void test('a successful gear swap ends a spin before the next pulse', (): void => {
  const world = shapeArena(['cleave_millwheel']);
  const player = world.player;
  player.inventory[0] = weapon;
  faceAt(player, offset(1, 0));
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim: offset(3, 0), targetId: null }], 1 / 60);
  for (let tick: number = 0; tick < 15; tick += 1) stepWorld(world, [], 1 / 60);
  const action = must(player.action, 'spin');
  assert.equal(action.phase, 'channel');
  const events = stepWorld(world, [{ type: 'equip', inventoryIndex: 0 }], 1 / 60);
  assert.equal(action.phase, 'recovery');
  assert.equal(events.filter((event): boolean => event.type === 'channel_end').length, 1);
});
