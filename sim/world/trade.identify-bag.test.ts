import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { bagUnidentified, isUnidentified, revealed, totalCost } from '../identify.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { stepWorld } from './step.ts';
import { appraiserHere } from './trade.ts';
import type { ItemInstance, World, WorldEvent } from './types.ts';

const shipped: Content = loadContent();
const content: Content = { ...shipped, world: { ...shipped.world, start: shipped.world.town } };

function hidden(uid: number, rarity: string): ItemInstance {
  return { ...must(generateItem(content, createRng(uid), uid, 60, null, rarity), rarity), unidentified: true };
}

function carrying(zone: string, gold: number): World {
  const world: World = worldIn(content, zone, 51);
  world.player.inventory.splice(0, 4, hidden(1, 'rare'), null, hidden(2, 'stormtouched'), hidden(3, 'rare'));
  world.stash[0] = hidden(4, 'rare');
  world.player.gold = gold;
  return world;
}

function identifyBag(world: World): readonly WorldEvent[] {
  return stepWorld(world, [{ type: 'trade', action: { type: 'identify_bag' } }], 1 / 60);
}

void test('in the Hideout one press reads everything in the bag for the usual price, with no panel open', (): void => {
  const world: World = carrying(content.world.town, 1_000_000);
  assert.equal(appraiserHere(world), true);
  assert.equal(world.service, null);
  const before: readonly (ItemInstance | null)[] = world.player.inventory.slice(0, 4);
  const cost: number = totalCost(bagUnidentified(world));
  const events: readonly WorldEvent[] = identifyBag(world);
  assert.deepEqual(world.player.inventory.slice(0, 4), before.map((item: ItemInstance | null): ItemInstance | null => (item === null ? null : revealed(item))));
  assert.equal(world.player.gold, 1_000_000 - cost);
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'item_identified').length, 3);
  assert.equal(isUnidentified(must(world.stash[0], 'the stashed piece')), true);
});

void test('with too little gold nothing is read, nothing is paid and the hero is told', (): void => {
  const world: World = carrying(content.world.town, 0);
  world.player.gold = totalCost(bagUnidentified(world)) - 1;
  const gold: number = world.player.gold;
  const events: readonly WorldEvent[] = identifyBag(world);
  assert.equal(bagUnidentified(world).length, 3);
  assert.equal(world.player.gold, gold);
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'no_gold'));
});

void test('away from the Appraiser the press does nothing', (): void => {
  const field: string = must([...content.zones.values()].find((zone): boolean => zone.packs.length > 0 && zone.npcs.length === 0), 'a field').id;
  const world: World = carrying(field, 1_000_000);
  assert.equal(appraiserHere(world), false);
  identifyBag(world);
  assert.equal(bagUnidentified(world).length, 3);
  assert.equal(world.player.gold, 1_000_000);
});
