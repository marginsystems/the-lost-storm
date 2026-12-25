import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { bagUnidentified, revealCarried, totalCost } from '../../sim/identify.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { World } from '../../sim/world/types.ts';
import { bagIdentifyModel } from './bag-identify.ts';

const content: Content = loadContent();

function carrying(gold: number): World {
  const world: World = worldIn(content, content.world.town, 6);
  for (const [index, rarity] of ['rare', 'rare', 'stormtouched'].entries()) {
    world.player.inventory[index] = { ...must(generateItem(content, createRng(index + 1), 70 + index, 60, null, rarity), rarity), unidentified: true };
  }
  world.player.gold = gold;
  return world;
}

void test('in the Hideout the bag offers to read all it holds, for the price of the bag alone', (): void => {
  const world: World = carrying(1_000_000);
  world.stash[0] = { ...must(world.player.inventory[0], 'a piece'), uid: 90 };
  assert.deepEqual(bagIdentifyModel(world), { total: totalCost(bagUnidentified(world)), short: 0 });
});

void test('the offer names the gold that is missing', (): void => {
  const world: World = carrying(0);
  const total: number = totalCost(bagUnidentified(world));
  world.player.gold = total - 30;
  assert.deepEqual(bagIdentifyModel(world), { total, short: 30 });
});

void test('there is no offer with nothing to read, or beside the Appraiser who has their own button', (): void => {
  const world: World = carrying(1_000_000);
  world.service = { kind: 'identify', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.equal(bagIdentifyModel(world), null);
  world.service = { kind: 'vendor', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.notEqual(bagIdentifyModel(world), null);
  revealCarried(world);
  assert.equal(bagIdentifyModel(world), null);
});
