import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { Content, ItemBaseDef, StatMod, WeaponKind } from './content/types.ts';
import { generateItem, itemLines, itemMods, keepsOwnBase, legacyRare, slotMods } from './items.ts';
import { createRng } from './rng.ts';
import { readItemList } from './save.ts';
import type { ItemInstance } from './world/types.ts';
import { must } from '../test/support.ts';

const content: Content = loadContent();
const cap: number = content.player.xp.maxLevel;
const plain: readonly ItemBaseDef[] = [...content.itemBases.values()].filter((base): boolean => base.weaponKind !== null && base.power === null && base.dropWeight > 0);

function drop(base: string, rarity: string, level: number, seed: number = 18): ItemInstance {
  return must(generateItem(content, createRng(seed), 1, level, base, rarity), base);
}

function builtIn(item: ItemInstance): readonly StatMod[] {
  const mods: readonly StatMod[] = itemMods(content, item);
  return mods.slice(0, mods.length - item.affixes.length);
}

function hit(mods: readonly StatMod[]): number {
  const total = (stat: string): number => mods.reduce((sum: number, mod: StatMod): number => (mod.stat === stat ? sum + mod.value : sum), 0);
  return ((total('damageMin') + total('damageMax')) / 2) * (1 + content.itemScaling.heroDamagePercent + total('damagePercent'));
}

void test('a yellow weapon hits at least as hard as the white one of its name and as the shared line, at every level', (): void => {
  for (const base of plain) {
    for (let level: number = base.minLevel; level <= cap; level += 1) {
      const rare: number = hit(builtIn(drop(base.id, 'rare', level)));
      assert.ok(rare >= hit(builtIn(drop(base.id, 'common', level))), `${base.id} at ${level}: white is stronger`);
      assert.ok(rare >= hit(slotMods(content, 'weapon', level)), `${base.id} at ${level}: the shared line is stronger`);
    }
  }
});

void test('at the level cap the heavy weapons and the best staff keep their own base, and the rest share the slot line', (): void => {
  const own: readonly ItemBaseDef[] = plain.filter((base): boolean => keepsOwnBase(content, base, cap));
  assert.deepEqual(new Set(own.map((base): WeaponKind | null => base.weaponKind)), new Set<WeaponKind>(['blunt', 'greatsword', 'staff']));
  for (const base of plain) {
    const rare: ItemInstance = drop(base.id, 'rare', cap);
    const expected: readonly StatMod[] = own.includes(base) ? builtIn(drop(base.id, 'common', cap)) : slotMods(content, 'weapon', cap);
    assert.deepEqual(builtIn(rare), expected, base.id);
    assert.equal(legacyRare(rare, 'weapon'), own.includes(base), base.id);
  }
});

void test('a preview shows what a fresh drop of that base and level has', (): void => {
  for (const base of plain) {
    for (const level of [base.minLevel, cap]) {
      const rare: ItemInstance = drop(base.id, 'rare', level);
      const shown = (item: ItemInstance, preview: boolean): readonly string[] => itemLines(content, item, preview).filter((line): boolean => line.source === 'implicit').map((line): string => line.text);
      assert.deepEqual(shown({ ...rare, affixes: [] }, true), shown(rare, false), `${base.id} at ${level}`);
    }
  }
});

void test('a fresh drop survives a save and a load with every number it dropped with', (): void => {
  for (const base of plain) {
    const rare: ItemInstance = drop(base.id, 'rare', cap);
    const loaded: ItemInstance = must(readItemList(content, JSON.parse(JSON.stringify([rare])))[0], base.id);
    assert.deepEqual(loaded, rare);
    assert.deepEqual(itemMods(content, loaded), itemMods(content, rare));
  }
});

void test('charms, armour and Legendary weapons roll the mark they always did', (): void => {
  for (const base of content.itemBases.values()) {
    if (base.slot === null || base.dropWeight === 0 || plain.includes(base)) continue;
    const marked: boolean = base.power === null && base.slot === 'charm';
    const item: ItemInstance = drop(base.id, base.power === null ? 'rare' : 'stormtouched', cap);
    assert.ok(item.affixes.every((affix): boolean => (affix.slotVersion === 1) === marked), base.id);
    assert.equal(keepsOwnBase(content, base, cap), false, base.id);
  }
});
