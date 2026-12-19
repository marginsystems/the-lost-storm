import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import { ITEM_SLOTS } from './content/types.ts';
import type { Content, RarityDef } from './content/types.ts';
import { generateItem, itemMods, rollPool, slotMods } from './items.ts';
import { createRng } from './rng.ts';
import { readItemList } from './save.ts';
import type { ItemInstance } from './world/types.ts';
import { must } from '../test/support.ts';

const content: Content = loadContent();
const rare: RarityDef = must(content.rarities.find((entry): boolean => entry.id === 'rare'), 'rare');
const cap: number = content.player.xp.maxLevel;

function gear(base: string, level: number, rarity: string = 'rare'): ItemInstance {
  return must(generateItem(content, createRng(18), 1, level, base, rarity), base);
}

void test('all yellow drops of one slot share base stats, roll pools and the level ceiling', (): void => {
  for (const slot of ITEM_SLOTS) {
    const bases = [...content.itemBases.values()].filter((base): boolean => base.slot === slot && base.power === null && base.dropWeight > 0);
    const first = must(bases[0], slot);
    const expected = itemMods(content, gear(first.id, cap));
    for (const base of bases) {
      const item: ItemInstance = gear(base.id, cap + 10);
      assert.equal(item.level, cap);
      assert.deepEqual(itemMods(content, item), expected, base.id);
    }
    const stats = new Set(rollPool(content, slot, rare, cap).map((line): string => line.stat));
    assert.equal(stats.has('moveSpeed'), slot === 'feet');
    assert.equal(stats.has('attackSpeed'), slot === 'hands' || slot === 'charm');
    const previous = slotMods(content, slot, 60);
    const gains = slotMods(content, slot, cap).map((line): number => line.value - must(previous.find((mod): boolean => mod.stat === line.stat), slot).value);
    assert.ok(gains.every((value): boolean => value >= 0));
    assert.ok(gains.some((value): boolean => value > 0));
  }
});

void test('existing armour shares its slot bonuses but retains saved rolls, including retired lines', (): void => {
  for (const rarity of ['common', 'magic', 'rare']) {
    const iron = gear('iron_sabatons', 60, rarity);
    assert.deepEqual(itemMods(content, iron), itemMods(content, { ...iron, base: 'stormrunner_boots' }));
  }
  const old = { ...gear('bastion_greaves', 60), affixes: [{ affix: 'fleet', value: 0.08 }] };
  const saved = must(readItemList(content, [old])[0], 'saved');
  assert.deepEqual(itemMods(content, saved).at(-1), { stat: 'moveSpeed', op: 'percent', value: 0.08 });
});

void test('new weapons and charms retain their slot rules on load and legacy items keep the old base', (): void => {
  for (const base of ['rusted_blade', 'ember_charm']) {
    const item = gear(base, cap);
    const old = { ...item, affixes: item.affixes.map(({ affix, value }) => ({ affix, value })) };
    assert.deepEqual(readItemList(content, [item, old]), [item, old]);
    assert.notDeepEqual(itemMods(content, item), itemMods(content, old));
  }
});
