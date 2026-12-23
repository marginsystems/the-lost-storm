import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import { ITEM_SLOTS } from './content/types.ts';
import type { Content, RarityDef } from './content/types.ts';
import { generateItem, itemMods, keepsOwnBase, rollPool, slotMods } from './items.ts';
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

void test('yellow drops of one slot share base stats unless a weapon keeps its own base, and all share roll pools and the level ceiling', (): void => {
  for (const slot of ITEM_SLOTS) {
    const bases = [...content.itemBases.values()].filter((base): boolean => base.slot === slot && base.power === null && base.dropWeight > 0);
    const sharing = bases.filter((base): boolean => !keepsOwnBase(content, base, cap));
    assert.equal(sharing.length < bases.length, slot === 'weapon');
    const expected = itemMods(content, gear(must(sharing[0], slot).id, cap));
    for (const base of bases) assert.equal(gear(base.id, cap + 10).level, cap);
    for (const base of sharing) assert.deepEqual(itemMods(content, gear(base.id, cap)), expected, base.id);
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

void test('legacy armour recovers its exact seed rolls and equipped resistance above the new limit stays intact', (): void => {
  const restore = (base: string): ItemInstance => must(generateItem(content, createRng(17), 17, cap, base, 'rare', null, 1, 1, 'restore'), base);
  assert.deepEqual(restore('stormcrest_helm').affixes, [{ affix: 'hearthwarm', value: 0.29 }, { affix: 'keen', value: 0.09 }, { affix: 'bastioned', value: 215 }]);
  assert.deepEqual(restore('citadel_plate').affixes, [{ affix: 'brimming', value: 65 }, { affix: 'stalwart', value: 226 }, { affix: 'grounded', value: 0.38 }]);
  assert.deepEqual(restore('bastion_greaves').affixes, [{ affix: 'fleet', value: 0.06 }, { affix: 'stalwart', value: 226 }, { affix: 'grounded', value: 0.38 }]);
  const old = { ...gear('citadel_plate', cap), affixes: ['grounded', 'hearthwarm', 'fireproof', 'dawnlit'].map((affix: string) => ({ affix, value: 0.49 })) };
  const saved = must(readItemList(content, [old])[0], 'saved');
  assert.deepEqual(saved.affixes, old.affixes);
  assert.equal(itemMods(content, saved).filter((mod): boolean => mod.value === 0.49).length, 4);
});

void test('offensive armour lines unlock at level 60 on three slots only', (): void => {
  for (const slot of ITEM_SLOTS) {
    const added = rollPool(content, slot, rare, 60).filter((line): boolean => line.minLevel === 60);
    assert.deepEqual(added.map((line): string => line.stat), ['head', 'chest', 'legs'].includes(slot) ? ['damagePercent', 'critMultiplier', 'damageMax'] : []);
    assert.ok(rollPool(content, slot, rare, 59).every((line): boolean => line.minLevel < 60));
  }
});

void test('saved offensive armour keeps its rolled values above the new ceilings', (): void => {
  const affixes = [{ affix: 'fierce', value: 0.24 }, { affix: 'merciless', value: 0.54 }, { affix: 'barbed', value: 84 }];
  for (const base of ['stormcrest_helm', 'citadel_plate', 'bastion_greaves']) {
    const saved = must(readItemList(content, [{ ...gear(base, cap), affixes }])[0], base);
    assert.deepEqual(saved.affixes, affixes);
    const mods = itemMods(content, saved);
    for (const line of affixes) assert.ok(mods.some((mod): boolean => mod.stat === content.affixes.get(line.affix)?.stat && mod.value === line.value));
  }
});
