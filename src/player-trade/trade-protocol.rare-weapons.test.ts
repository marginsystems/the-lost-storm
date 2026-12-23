import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { generateItem, itemMods } from '../../sim/items.ts';
import { createRng } from '../../sim/rng.ts';
import type { LedgerItem } from '../../sim/world/ledger.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { readLedgerItem } from '../backend/ledger-read.ts';
import type { TradeItem } from './trade-protocol.ts';
import { readTradeItem } from './trade-protocol.ts';

const content: Content = loadContent();
const ID: string = `itm_${'a'.repeat(22)}`;
const LEVEL: number = content.player.xp.maxLevel;

function drop(base: string): ItemInstance {
  return must(generateItem(content, createRng(5), 1, LEVEL, base, 'rare'), base);
}

function received(item: TradeItem | LedgerItem): ItemInstance {
  return { uid: 1, base: item.base, rarity: item.rarity, level: item.level, affixes: [...item.affixes], ledger: item.id };
}

void test('a yellow weapon reaches the other player and the ledger with every number, whichever built-in stats it was rolled with', (): void => {
  for (const base of ['last_light_greatsword', 'summit_maul', 'thunderhead_stave', 'galeburst_repeater', 'squallglass_longsword']) {
    const fresh: ItemInstance = drop(base);
    const shared: ItemInstance = { ...fresh, affixes: fresh.affixes.map(({ affix, value }) => ({ affix, value, slotVersion: 1 })) };
    const own: ItemInstance = { ...fresh, affixes: fresh.affixes.map(({ affix, value }) => ({ affix, value })) };
    for (const item of [fresh, shared, own]) {
      const frame: unknown = JSON.parse(JSON.stringify({ id: ID, base: item.base, rarity: item.rarity, level: item.level, affixes: item.affixes }));
      assert.deepEqual(itemMods(content, received(must(readTradeItem(frame), 'trade'))), itemMods(content, item), base);
      assert.deepEqual(itemMods(content, received(must(readLedgerItem(content, frame), 'ledger'))), itemMods(content, item), base);
    }
  }
});
