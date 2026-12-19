import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import { loadContent } from './content/content.ts';
import type { Content, ItemBaseDef, RarityDef, StatMod } from './content/types.ts';
import { generateItem, itemMods, scaledBaseMods, slotMods } from './items.ts';
import { createRng } from './rng.ts';
import type { ItemInstance } from './world/types.ts';

const content: Content = loadContent();
const LEVELS: readonly number[] = [1, 12, 30, 45, 60];

function legendary(): RarityDef {
  return must(content.rarities.find((rarity: RarityDef): boolean => rarity.powers), 'legendary rarity');
}

function plain(): RarityDef {
  return must(content.rarities.findLast((rarity: RarityDef): boolean => !rarity.powers), 'plain rarity');
}

function bare(base: ItemBaseDef, rarity: RarityDef, level: number): ItemInstance {
  return { uid: 1, base: base.id, rarity: rarity.id, level, affixes: [], ledger: null };
}

function valueOf(mods: readonly StatMod[], wanted: StatMod): number {
  return mods.filter((mod: StatMod): boolean => mod.stat === wanted.stat && mod.op === wanted.op).reduce((sum: number, mod: StatMod): number => sum + mod.value, 0);
}

function plainBases(base: ItemBaseDef, level: number): readonly ItemBaseDef[] {
  return [...content.itemBases.values()].filter(
    (other: ItemBaseDef): boolean => other.power === null && other.dropWeight > 0 && other.slot === base.slot && other.weaponKind === base.weaponKind && other.minLevel <= level,
  );
}

function newestPlain(base: ItemBaseDef, level: number): ItemBaseDef | null {
  const found: readonly ItemBaseDef[] = plainBases(base, level);
  const top: number = Math.max(...found.map((other: ItemBaseDef): number => other.minLevel));
  return found.find((other: ItemBaseDef): boolean => other.minLevel === top) ?? null;
}

void test('a legendary carries at least every base stat of the newest original plain base of its slot at its level', () => {
  for (const base of content.itemBases.values()) {
    if (base.power === null) continue;
    for (const level of LEVELS.filter((at: number): boolean => at >= base.minLevel)) {
      const peer: ItemBaseDef | null = newestPlain(base, level);
      if (peer === null) continue;
      const worn: readonly StatMod[] = itemMods(content, bare(base, legendary(), level));
      const rare: readonly StatMod[] = scaledBaseMods(content, peer.implicit, level);
      for (const mod of rare) assert.ok(valueOf(worn, mod) >= mod.value, `${base.id} at ${level} has less ${mod.stat} than ${peer.id}`);
    }
  }
});

void test('a legendary keeps its own base stats where they are stronger', () => {
  const wheel: ItemBaseDef = must(content.itemBases.get('the_unbroken_wheel'), 'the_unbroken_wheel');
  const own: readonly StatMod[] = itemMods(content, bare(wheel, plain(), 50));
  const lifted: readonly StatMod[] = itemMods(content, bare(wheel, legendary(), 50));
  for (const mod of own) assert.ok(valueOf(lifted, mod) >= mod.value, `${mod.stat} fell`);
});

void test('ordinary bracers use the shared glove stats', () => {
  const bracers: ItemBaseDef = must(content.itemBases.get('rampart_vambraces'), 'rampart_vambraces');
  const mods: readonly StatMod[] = itemMods(content, bare(bracers, plain(), 50));
  assert.deepEqual(
    mods.map((mod: StatMod): string => mod.stat),
    slotMods(content, 'hands', 50).map((mod: StatMod): string => mod.stat),
  );
});

void test('a new legendary rolls the most affixes a rare can', () => {
  const rare: number = plain().affixMax;
  const rolled: ItemInstance = must(generateItem(content, createRng(7), 1, 50, 'grinders_bracers', legendary().id), 'grinders_bracers');
  assert.equal(rolled.affixes.length, rare);
});
