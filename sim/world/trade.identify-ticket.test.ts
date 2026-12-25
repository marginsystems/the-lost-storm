import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { isUnidentified } from '../identify.ts';
import { generateItem } from '../items.ts';
import { createRng } from '../rng.ts';
import { confirmItem, reserveItem } from './ledger.ts';
import type { TradeAction } from './command-types.ts';
import { handleTrade } from './trade.ts';
import type { ItemInstance, World } from './types.ts';

const content: Content = loadContent();
const TICKET: number = 1234;
const LEDGER: string = 'itm_AAAAAAAAAAAAAAAAAAAAAA';

const WAYS: readonly TradeAction[] = [{ type: 'identify', place: 'bag', index: 0 }, { type: 'identify_all' }, { type: 'identify_bag' }];

for (const action of WAYS) {
  void test(`a find read with ${action.type} before the server answers is still verified by the late answer`, (): void => {
    const world: World = worldIn(content, content.world.town, 51);
    const rolled: ItemInstance = must(generateItem(content, createRng(1), 1, 60, null, 'rare'), 'a rare');
    world.player.inventory[0] = { ...rolled, unidentified: true };
    world.player.gold = 1_000_000;
    if (action.type !== 'identify_bag') world.service = { kind: 'identify', owner: 'any', anchor: { x: 0, z: 0 } };
    assert.equal(reserveItem(world, rolled.uid, TICKET, false), true);
    handleTrade(world, action);
    const read: ItemInstance = must(world.player.inventory[0], 'the piece');
    assert.equal(isUnidentified(read), false);
    assert.equal(read.pendingTicket, TICKET);
    const { base, rarity, level, affixes } = rolled;
    assert.equal(confirmItem(world, rolled.uid, { id: LEDGER, base, rarity, level, affixes }, TICKET), true);
    assert.deepEqual(world.player.inventory[0], { ...rolled, ledger: LEDGER });
  });
}
