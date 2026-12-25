import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ServiceKind } from '../../sim/content/trade-types.ts';
import type { Content, ItemSlot } from '../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { generateItem, isStoryItem, slotOf } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { handleTrade, sellPrice, vendorStock } from '../../sim/world/trade.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { mightSpare, sparesOf } from './spare-sale.ts';
import type { Weighed } from './spare-sale.ts';
import { SALE_WORDS, saleCommand } from './trade-actions.ts';

const content: Content = loadContent();
const TRADER: string = 'any';

function piece(uid: number, rarity: string, level: number = 60, slot: ItemSlot | null = null): ItemInstance {
  for (let seed: number = uid * 100; seed < uid * 100 + 100; seed += 1) {
    const item: ItemInstance | null = generateItem(content, createRng(seed), uid, level, null, rarity);
    const found: ItemSlot | null = item === null ? null : slotOf(content, item);
    if (item !== null && found !== null && !isStoryItem(content, item) && (slot === null || slot === found)) return item;
  }
  throw new Error(`no ${rarity} piece`);
}

function at(kind: ServiceKind | null, bag: readonly ItemInstance[]): World {
  const world: World = worldIn(content, content.world.start, 3);
  world.player.inventory = world.player.inventory.map((_: ItemInstance | null, index: number): ItemInstance | null => bag[index] ?? null);
  world.service = kind === null ? null : { kind, owner: TRADER, anchor: { x: 0, z: 0 } };
  return world;
}

function weighed(worse: readonly number[], better: readonly number[] = []): Weighed {
  return { has: (uid: number): boolean => worse.includes(uid), knows: (uid: number): boolean => worse.includes(uid) || better.includes(uid) };
}

void test('spares are the common and magic pieces weighed as no better, and the price names all of them', (): void => {
  const bag: readonly ItemInstance[] = [piece(1, 'common'), piece(2, 'magic'), piece(3, 'common')];
  const world: World = at('vendor', bag);
  const { uids, gold } = sparesOf(world, weighed([1, 2], [3]));
  assert.deepEqual(new Set<number>(uids), new Set<number>([1, 2]));
  assert.equal(gold, sellPrice(content, must(bag[0], 'common')) + sellPrice(content, must(bag[1], 'magic')));
});

void test('rare, legendary, unread, story and usable things and a piece with a pending ticket are never spares, whatever they weigh', (): void => {
  const plain = { rarity: 'common', ledger: null, level: 1, affixes: [] } as const;
  const scroll: string = must([...content.itemBases.values()].find((base): boolean => base.use !== null), 'a scroll').id;
  const bag: readonly ItemInstance[] = [piece(1, 'rare'), piece(2, 'stormtouched'), { ...piece(3, 'magic'), unidentified: true }, { ...plain, uid: 4, base: 'worn_journal' }, { ...plain, uid: 5, base: scroll }, { ...piece(6, 'common'), pendingTicket: 12 }];
  const world: World = at('vendor', bag);
  assert.deepEqual(bag.map((item: ItemInstance): boolean => mightSpare(world, item)), [false, false, false, false, false, false]);
  assert.deepEqual(sparesOf(world, weighed([1, 2, 3, 4, 5, 6])), { uids: [], gold: 0 });
});

void test('nothing is offered before every piece is weighed, nor away from a trader', (): void => {
  const bag: readonly ItemInstance[] = [piece(1, 'common'), piece(2, 'magic')];
  assert.deepEqual(sparesOf(at('vendor', bag), weighed([1])).uids, []);
  for (const kind of [null, 'stash', 'identify'] as const) assert.deepEqual(sparesOf(at(kind, bag), weighed([1, 2])).uids, []);
});

void test('one press sells exactly the spares, pays what the button says and keeps the best six to buy back', (): void => {
  const bag: readonly ItemInstance[] = Array.from({ length: 18 }, (_: unknown, index: number): ItemInstance => piece(index + 1, index % 3 === 0 ? 'magic' : 'common', 50 + index));
  const kept: readonly ItemInstance[] = [piece(40, 'rare'), piece(41, 'magic')];
  const world: World = at('vendor', [...bag, ...kept]);
  for (const slot of ITEM_SLOTS) world.player.equipped[slot] = piece(60 + ITEM_SLOTS.indexOf(slot), 'magic', 60, slot);
  vendorStock(world, TRADER);
  const worn: string = JSON.stringify(world.player.equipped);
  const before: number = world.player.gold;
  const spares = sparesOf(world, weighed(bag.map((item: ItemInstance): number => item.uid), [41]));
  const command = must(saleCommand(world, spares.uids), 'a sale');
  assert.ok(command.type === 'trade');
  handleTrade(world, command.action);
  assert.equal(world.player.gold, before + spares.gold);
  assert.deepEqual(world.player.inventory.filter((item: ItemInstance | null): boolean => item !== null), kept);
  assert.equal(JSON.stringify(world.player.equipped), worn);
  const back: readonly number[] = must(world.vendors[TRADER], 'the shelf').buyback.map((item: ItemInstance): number => sellPrice(content, item));
  const best: readonly number[] = bag.map((item: ItemInstance): number => sellPrice(content, item)).toSorted((a: number, b: number): number => b - a).slice(0, content.trade.buybackSize);
  assert.deepEqual(back, best);
});

void test('the button counts in words for one and for many', (): void => {
  assert.equal(SALE_WORDS.spares(1, 40), 'Sell 1 spare piece · 40 gold');
  assert.equal(SALE_WORDS.spares(14, 860), 'Sell 14 spare pieces · 860 gold');
});
