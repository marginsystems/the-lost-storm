import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { buyRefusal, cardVerbs } from './bag-card.ts';

const content: Content = loadContent();
const SLOT = 3;

function holding(): World {
  const world: World = worldIn(content, content.world.start, 2);
  const item: ItemInstance = must(generateItem(content, createRng(4), 4100, 2, 'stormsteel_sword', 'common'), 'item');
  world.player.inventory[SLOT] = item;
  return world;
}

void test('away from a trader the card wears the item or drops it', (): void => {
  assert.deepEqual(cardVerbs(holding(), SLOT), { main: 'equip', other: 'drop' });
});

void test('at the trader the card sells first and still lets the player wear it', (): void => {
  const world: World = holding();
  world.service = { kind: 'vendor', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.deepEqual(cardVerbs(world, SLOT), { main: 'sell', other: 'equip' });
});

void test('an empty slot has no card', (): void => {
  assert.deepEqual(cardVerbs(holding(), SLOT + 1), { main: null, other: null });
});

void test('an item nobody has identified offers no way to wear it, so the card has no button that can only refuse', (): void => {
  const world: World = holding();
  const item: ItemInstance = must(world.player.inventory[SLOT], 'item');
  world.player.inventory[SLOT] = { ...item, unidentified: true };
  assert.deepEqual(cardVerbs(world, SLOT), { main: null, other: 'drop' });
  world.service = { kind: 'vendor', owner: 'any', anchor: { x: 0, z: 0 } };
  assert.deepEqual(cardVerbs(world, SLOT), { main: 'sell', other: null });
});

void test('a purchase is refused for gold first, then for room', (): void => {
  assert.equal(buyRefusal({ price: 12, gold: 4, room: false }), 'gold');
  assert.equal(buyRefusal({ price: 12, gold: 12, room: false }), 'room');
  assert.equal(buyRefusal({ price: 12, gold: 12, room: true }), null);
});
