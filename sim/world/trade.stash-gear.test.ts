import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { generateItem, isStoryItem, slotOf } from '../items.ts';
import { createRng } from '../rng.ts';
import { stepWorld } from './step.ts';
import type { Station } from './trade.ts';
import { gearInBag, openStation, stationAt } from './trade.ts';
import type { ItemInstance, World, WorldEvent } from './types.ts';

const shipped: Content = loadContent();
const content: Content = { ...shipped, world: { ...shipped.world, start: shipped.world.town } };
const RARITIES: readonly string[] = ['common', 'magic', 'rare', 'stormtouched'];

function made(uid: number, rarity: string): ItemInstance {
  return must(generateItem(content, createRng(uid), uid, 60, null, rarity), rarity);
}

function gear(count: number): ItemInstance[] {
  const found: ItemInstance[] = [];
  for (let uid: number = 1000; found.length < count; uid += 1) {
    const item: ItemInstance = made(uid, RARITIES[uid % RARITIES.length] ?? 'common');
    if (slotOf(content, item) !== null && !isStoryItem(content, item)) found.push(item);
  }
  return found;
}

function atStash(seed: number): World {
  const world: World = worldIn(content, content.world.town, seed);
  const station: Station = must(
    world.zone.props.flatMap((_: unknown, index: number): Station[] => {
      const found: Station | null = stationAt(world, index);
      return found?.service === 'stash' ? [found] : [];
    })[0],
    'stash',
  );
  world.player.pos = { x: station.placed.x + 1, z: station.placed.z };
  world.player.path = [];
  openStation(world, station);
  return world;
}

function storeAll(world: World): readonly WorldEvent[] {
  return stepWorld(world, [{ type: 'trade', action: { type: 'stash_gear' } }], 1 / 60);
}

function uids(list: readonly (ItemInstance | null)[]): readonly number[] {
  return list.flatMap((item: ItemInstance | null): number[] => (item === null ? [] : [item.uid]));
}

function told(events: readonly WorldEvent[]): boolean {
  return events.some((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'stash_full');
}

void test('one press puts twenty pieces away as they are and leaves the worn ones on', (): void => {
  const world: World = atStash(41);
  const pieces: readonly ItemInstance[] = gear(20);
  world.player.inventory = world.player.inventory.map((_: ItemInstance | null, index: number): ItemInstance | null => pieces[index] ?? null);
  const worn: string = JSON.stringify(world.player.equipped);
  assert.equal(gearInBag(world).length, 20);
  const events: readonly WorldEvent[] = storeAll(world);
  assert.deepEqual(uids(world.player.inventory), []);
  assert.deepEqual(world.stash.filter((item: ItemInstance | null): boolean => item !== null), pieces);
  assert.equal(JSON.stringify(world.player.equipped), worn);
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'character_changed').length, 1);
  assert.equal(told(events), false);
});

void test('scrolls and story things stay in the bag', (): void => {
  const world: World = atStash(42);
  const [piece] = gear(1);
  const plain = { rarity: 'common', ledger: null, level: 1, affixes: [] } as const;
  const scroll: ItemInstance = { ...plain, uid: 900, base: must([...content.itemBases.values()].find((base): boolean => base.use !== null), 'a scroll').id };
  const book: ItemInstance = { ...plain, uid: 901, base: 'worn_journal' };
  world.player.inventory.splice(0, 3, scroll, must(piece, 'piece'), book);
  storeAll(world);
  assert.deepEqual(uids(world.player.inventory), [900, 901]);
  assert.deepEqual(uids(world.stash), [must(piece, 'piece').uid]);
});

void test('a stash with too little room takes what fits, keeps the rest in the bag and says so once', (): void => {
  const world: World = atStash(43);
  const pieces: readonly ItemInstance[] = gear(5);
  world.stash = world.stash.map((_: ItemInstance | null, index: number): ItemInstance | null => (index < 2 ? null : made(5000 + index, 'common')));
  world.player.inventory.splice(0, 5, ...pieces);
  const events: readonly WorldEvent[] = storeAll(world);
  assert.deepEqual(uids(world.player.inventory), pieces.slice(2).map((item: ItemInstance): number => item.uid));
  assert.deepEqual(uids(world.stash.slice(0, 2)), pieces.slice(0, 2).map((item: ItemInstance): number => item.uid));
  assert.equal(events.filter((event: WorldEvent): boolean => event.type === 'notice').length, 1);
  assert.equal(told(events), true);
});

void test('nothing moves away from the stash', (): void => {
  const world: World = worldIn(content, content.world.town, 44);
  const pieces: readonly ItemInstance[] = gear(3);
  world.player.inventory.splice(0, 3, ...pieces);
  storeAll(world);
  assert.deepEqual(uids(world.player.inventory), pieces.map((item: ItemInstance): number => item.uid));
  assert.deepEqual(uids(world.stash), []);
});
