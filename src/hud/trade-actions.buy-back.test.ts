import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import { handleTrade, sellPrice } from '../../sim/world/trade.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { saleCommand } from './trade-actions.ts';

const content: Content = loadContent();

void test('when more is sold than the shelf holds, the dearest pieces are the ones that can be bought back', (): void => {
  const world: World = worldIn(content, content.world.start, 3);
  const bag: readonly ItemInstance[] = Array.from({ length: content.trade.buybackSize * 2 }, (_: unknown, index: number): ItemInstance => must(generateItem(content, createRng(index + 1), index + 1, 60 - index, 'gale_charm', 'magic'), 'a charm'));
  world.player.inventory = world.player.inventory.map((_: ItemInstance | null, index: number): ItemInstance | null => bag[index] ?? null);
  world.service = { kind: 'vendor', owner: 'any', anchor: { x: 0, z: 0 } };
  const command = must(saleCommand(world, bag.map((item: ItemInstance): number => item.uid)), 'a sale');
  assert.ok(command.type === 'trade');
  handleTrade(world, command.action);
  const dearest: readonly number[] = bag.map((item: ItemInstance): number => sellPrice(content, item)).toSorted((a: number, b: number): number => b - a).slice(0, content.trade.buybackSize);
  assert.deepEqual(must(world.vendors['any'], 'the shelf').buyback.map((item: ItemInstance): number => sellPrice(content, item)), dearest);
});
