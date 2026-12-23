import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ServiceKind } from '../../sim/content/trade-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { identifyCost } from '../../sim/identify.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { cardVerbs, identifyShort, tapReads } from './bag-card.ts';

const content: Content = loadContent();
const SLOT = 3;

function at(kind: ServiceKind | null, unidentified: boolean): World {
  const world: World = worldIn(content, content.world.start, 2);
  const item: ItemInstance = must(generateItem(content, createRng(4), 4100, 2, 'stormsteel_sword', 'rare'), 'item');
  world.player.inventory[SLOT] = unidentified ? { ...item, unidentified: true } : item;
  world.service = kind === null ? null : { kind, owner: 'any', anchor: { x: 0, z: 0 } };
  return world;
}

void test('at the appraiser the card of an unread item offers to identify it, and a known one is worn as ever', (): void => {
  assert.deepEqual(cardVerbs(at('identify', true), SLOT), { main: 'identify', other: 'drop' });
  assert.deepEqual(cardVerbs(at('identify', false), SLOT), { main: 'equip', other: 'drop' });
});

void test('a tap on a phone reads first wherever it could spend gold or change what is worn', (): void => {
  for (const kind of [null, 'vendor', 'identify', 'porter'] as const) assert.equal(tapReads(at(kind, false)), true, String(kind));
  for (const kind of ['stash', 'auction'] as const) assert.equal(tapReads(at(kind, false)), false, kind);
});

void test('the card says how much gold is missing', (): void => {
  const world: World = at('identify', true);
  const item: ItemInstance = must(world.player.inventory[SLOT], 'item');
  const cost: number = identifyCost(content, item);
  world.player.gold = cost - 1;
  assert.equal(identifyShort(world, item), 1);
  world.player.gold = cost + 5;
  assert.equal(identifyShort(world, item), 0);
});
