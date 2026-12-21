import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { sellPrice } from '../../sim/world/trade.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { UNSELLABLE_HINT } from '../auction/auction-model.ts';
import { bagAction, inventoryHint, junkUids, offeredItem, SALE_WORDS, saleCommand, saleEmptyText, unsellable } from './trade-actions.ts';

const content: Content = loadContent();
const CLICKS = ['click', 'ctrl', 'right'] as const;

function sword(uid: number): ItemInstance {
  return { ...must(generateItem(content, createRng(uid), uid, 2, 'stormsteel_sword', 'magic'), 'item'), uid };
}

function holding(items: Readonly<Record<number, ItemInstance>>): World {
  const world: World = worldIn(content, content.world.start, 2);
  for (const [index, item] of Object.entries(items)) world.player.inventory[Number(index)] = item;
  return world;
}

function atVendor(world: World): World {
  world.service = { kind: 'vendor', owner: 'any', anchor: { x: 0, z: 0 } };
  return world;
}

void test('a bag click equips whether or not the trader is open, and never sells', (): void => {
  const item: ItemInstance = sword(4001);
  const world: World = holding({ 4: item });
  assert.deepEqual(bagAction(world, 4, 'click'), { kind: 'send', command: { type: 'equip', inventoryIndex: 4 } });
  assert.deepEqual(bagAction(world, 4, 'ctrl'), { kind: 'send', command: { type: 'equip', inventoryIndex: 4 } });
  assert.deepEqual(bagAction(world, 4, 'right'), { kind: 'send', command: { type: 'drop', inventoryIndex: 4 } });
  assert.equal(inventoryHint(world, item, false, false), 'Click to equip · Right click to drop');
  assert.equal(inventoryHint(world, item, true, false), 'Tap to equip');
  atVendor(world);
  assert.deepEqual(bagAction(world, 4, 'click'), { kind: 'send', command: { type: 'equip', inventoryIndex: 4 } });
  assert.deepEqual(bagAction(world, 4, 'ctrl'), { kind: 'send', command: { type: 'equip', inventoryIndex: 4 } });
  for (const click of CLICKS) {
    const action = bagAction(world, 4, click);
    assert.ok(action.kind !== 'send' || action.command.type !== 'trade', click);
  }
});

void test('at the trader a right click offers the item and shows its price before any sale', (): void => {
  const item: ItemInstance = sword(4002);
  const world: World = atVendor(holding({ 1: item }));
  assert.deepEqual(bagAction(world, 1, 'right'), { kind: 'offer', uid: 4002 });
  const price: number = sellPrice(content, item);
  assert.equal(inventoryHint(world, item, false, false), `Click to equip · Right click to offer for ${price} gold`);
  assert.equal(SALE_WORDS.button(price), `Sell · ${price} gold`);
  assert.equal(saleEmptyText(false), 'Shift-click or right-click bag items to select them');
  assert.equal(saleEmptyText(true), 'Hold each bag item to select it for sale');
});

void test('the sell button sells the offered item wherever it sits, and nothing once it has left the bag', (): void => {
  const item: ItemInstance = sword(4003);
  const world: World = atVendor(holding({ 5: item }));
  assert.deepEqual(saleCommand(world, [4003]), { type: 'trade', action: { type: 'sell_many', uids: [4003] } });
  assert.equal(offeredItem(world, 4003), item);
  assert.equal(saleCommand(world, []), null);
  world.player.inventory[5] = null;
  world.player.inventory[2] = item;
  assert.deepEqual(saleCommand(world, [4003]), { type: 'trade', action: { type: 'sell_many', uids: [4003] } });
  world.player.inventory[2] = null;
  world.player.equipped.weapon = item;
  assert.equal(offeredItem(world, 4003), null);
  assert.equal(saleCommand(world, [4003]), null);
  world.player.inventory[2] = item;
  world.service = null;
  assert.equal(saleCommand(world, [4003]), null);
});

void test('a story item is never dropped, offered or sold from the bag, though it can be stashed', (): void => {
  const journal: ItemInstance = { uid: 5100, base: 'worn_journal', rarity: 'common', level: 1, affixes: [], ledger: null };
  const world: World = holding({ 0: journal });
  assert.deepEqual(bagAction(world, 0, 'right'), { kind: 'deny' });
  atVendor(world);
  assert.deepEqual(bagAction(world, 0, 'right'), { kind: 'deny' });
  assert.equal(saleCommand(world, [5100]), null);
  world.service = { kind: 'stash', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.deepEqual(bagAction(world, 0, 'right'), { kind: 'send', command: { type: 'trade', action: { type: 'stash', inventoryIndex: 0 } } });
});

void test('at the stash every bag click stores the item', (): void => {
  const item: ItemInstance = sword(4004);
  const world: World = holding({ 2: item });
  world.service = { kind: 'stash', owner: 'any', anchor: { x: 0, z: 0 } };
  for (const click of CLICKS) assert.deepEqual(bagAction(world, 2, click), { kind: 'send', command: { type: 'trade', action: { type: 'stash', inventoryIndex: 2 } } });
  assert.equal(inventoryHint(world, item, false, false), 'Click to stash');
});

void test('at the auctioneer a bag click or right click picks the item to sell instead of sending a command', (): void => {
  const item: ItemInstance = { ...sword(4005), ledger: 'itm_AAAAAAAAAAAAAAAAAAAAAA' };
  const world: World = holding({ 1: item });
  world.service = { kind: 'auction', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.deepEqual(bagAction(world, 1, 'click'), { kind: 'pick' });
  assert.deepEqual(bagAction(world, 1, 'ctrl'), { kind: 'pick' });
  assert.deepEqual(bagAction(world, 1, 'right'), { kind: 'pick' });
  assert.equal(inventoryHint(world, item, false, false), 'Click to pick to sell');
  assert.equal(inventoryHint(world, { ...item, ledger: null }, false, true), UNSELLABLE_HINT);
  assert.equal(inventoryHint(world, { ...item, ledger: null }, false, false), '');
});

void test('a story item is never called unsellable, even unrecorded', (): void => {
  const world: World = holding({});
  const journal: ItemInstance = { uid: 4006, base: 'worn_journal', rarity: 'common', level: 1, affixes: [], ledger: null };
  assert.equal(unsellable(world, journal, true), false);
  assert.equal(unsellable(world, { ...sword(4007), ledger: null }, true), true);
  assert.equal(unsellable(world, { ...sword(4007), ledger: null }, false), false);
});

void test('a bag click uses a usable good, and the trader is never offered it', (): void => {
  const good: ItemInstance = { ...must(generateItem(content, createRng(4100), 4100, 1, 'folded_hour', null), 'good'), uid: 4100 };
  const world: World = holding({ 2: good });
  assert.deepEqual(bagAction(world, 2, 'click'), { kind: 'send', command: { type: 'use_item', inventoryIndex: 2 } });
  assert.deepEqual(bagAction(world, 2, 'right'), { kind: 'send', command: { type: 'drop', inventoryIndex: 2 } });
  assert.equal(inventoryHint(world, good, false, false), 'Click to use · Right click to drop');
  atVendor(world);
  assert.deepEqual(bagAction(world, 2, 'click'), { kind: 'send', command: { type: 'use_item', inventoryIndex: 2 } });
  assert.deepEqual(bagAction(world, 2, 'right'), { kind: 'deny' });
  assert.equal(offeredItem(world, good.uid), null);
  assert.equal(inventoryHint(world, good, false, false), 'Click to use');
});

void test('junkUids selects only identified sellable non-usable items of the requested rarity at a vendor', (): void => {
  const common: ItemInstance = { ...must(generateItem(content, createRng(1), 301, 2, 'rusted_blade', 'common'), 'common'), uid: 301 };
  const magic: ItemInstance = sword(302);
  const rare: ItemInstance = { ...must(generateItem(content, createRng(3), 303, 2, 'stormsteel_sword', 'rare'), 'rare'), uid: 303 };
  const hiddenMagic: ItemInstance = { ...sword(304), unidentified: true };
  const journal: ItemInstance = { uid: 305, base: 'worn_journal', rarity: 'common', level: 1, affixes: [], ledger: null };
  const thread: ItemInstance = { uid: 306, base: 'folded_hour', rarity: 'common', level: 1, affixes: [], ledger: null };
  const world: World = holding({ 0: common, 1: magic, 2: rare, 3: hiddenMagic, 4: journal, 5: thread });

  assert.deepEqual(junkUids(world, 'common'), []);
  assert.deepEqual(junkUids(world, 'magic'), []);
  atVendor(world);
  assert.deepEqual(junkUids(world, 'common'), [301]);
  assert.deepEqual(junkUids(world, 'magic'), [302]);
});
