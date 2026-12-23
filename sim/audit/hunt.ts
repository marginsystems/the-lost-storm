import type { AffixDef, DropLean, ItemBaseDef, ItemSlot, RarityDef } from '../content/types.ts';
import { ITEM_SLOTS } from '../content/types.ts';
import { affixValue, keepsOwnBase, leanedWeight, rollPool } from '../items.ts';
import { depthLevel } from '../world/run-state.ts';
import type { ItemInstance, RolledAffix } from '../world/types.ts';
import { keepsStyle, wearing } from './owned.ts';
import { gainOf, scoreOf } from './scale.ts';
import type { Bench, Gain } from './scale.ts';

export const HUNT = { roll: 0.75, lines: 4, tried: 5, bases: 2, leastGain: 0.01, uid: -1 } as const;

const SLOT_STATS: RolledAffix = { affix: 'fresh', value: 0, slotVersion: 1 };
const OWN_STATS: RolledAffix = { affix: 'fresh', value: 0 };

export interface LineWorth {
  readonly affix: AffixDef;
  readonly value: number;
  readonly slots: readonly ItemSlot[];
  readonly gain: Gain;
}

export interface Quarry {
  readonly base: ItemBaseDef;
  readonly slot: ItemSlot;
  readonly level: number;
  readonly rarity: RarityDef;
  readonly lines: readonly AffixDef[];
  readonly gain: Gain;
  readonly bare: Gain;
  readonly areas: readonly DropLean[];
}

export interface DropLevel {
  readonly level: number;
  readonly fromDepth: number | null;
}

export function dropLevel(bench: Bench): DropLevel {
  const depths = bench.content.runTable.depths;
  if (bench.place.depth === null) return { level: Math.max(1, Math.min(bench.place.level, bench.subject.level)), fromDepth: null };
  const level: number = depthLevel(depths, Math.max(1, bench.subject.run.bestDepth, bench.place.depth));
  let fromDepth: number = 1;
  while (depthLevel(depths, fromDepth) < level) fromDepth += 1;
  return { level, fromDepth };
}

function rolled(affix: AffixDef, level: number): RolledAffix {
  return { affix: affix.id, value: affixValue(affix, level, 1, affix.min + (affix.max - affix.min) * HUNT.roll) };
}

function withLine(item: ItemInstance, line: RolledAffix): ItemInstance {
  return { ...item, affixes: [...item.affixes, line] };
}

function rarityFor(bench: Bench, powered: boolean): RarityDef | null {
  return bench.content.rarities.filter((rarity: RarityDef): boolean => rarity.powers === powered).toSorted((a: RarityDef, b: RarityDef): number => b.affixMax - a.affixMax)[0] ?? null;
}

export function lineWorths(bench: Bench, level: number): readonly LineWorth[] {
  const rarity: RarityDef | null = rarityFor(bench, true) ?? rarityFor(bench, false);
  if (rarity === null) return [];
  const found: Map<string, LineWorth> = new Map<string, LineWorth>();
  for (const slot of ITEM_SLOTS) {
    const worn: ItemInstance | null = bench.subject.equipped[slot];
    for (const affix of rollPool(bench.content, slot, rarity, level)) {
      const known: LineWorth | undefined = found.get(affix.id);
      if (known !== undefined) {
        found.set(affix.id, { ...known, slots: [...known.slots, slot] });
        continue;
      }
      if (worn === null) continue;
      const line: RolledAffix = rolled(affix, level);
      found.set(affix.id, { affix, value: line.value, slots: [slot], gain: gainOf(bench.worth({ equipped: wearing(bench.subject.equipped, slot, withLine(worn, line)) }), bench.now) });
    }
  }
  return [...found.values()].toSorted((a: LineWorth, b: LineWorth): number => worthOfGain(b.gain) - worthOfGain(a.gain));
}

function worthOfGain(gain: Gain): number {
  return (1 + gain.damage) * (1 + gain.toughness);
}

function bestLines(bench: Bench, slot: ItemSlot, bare: ItemInstance, rarity: RarityDef): readonly AffixDef[] {
  const before: number = scoreOf(bench.worth({ equipped: wearing(bench.subject.equipped, slot, bare) }), 'balanced');
  return rollPool(bench.content, slot, rarity, bare.level)
    .map((affix: AffixDef): { readonly affix: AffixDef; readonly lift: number } => ({ affix, lift: scoreOf(bench.worth({ equipped: wearing(bench.subject.equipped, slot, withLine(bare, rolled(affix, bare.level))) }), 'balanced') - before }))
    .filter((entry): boolean => entry.lift > 0)
    .toSorted((a, b): number => b.lift - a.lift)
    .filter((entry, index, ranked): boolean => ranked.findIndex((other): boolean => other.affix.stat === entry.affix.stat) === index)
    .slice(0, Math.min(HUNT.lines, rarity.affixMax))
    .map((entry): AffixDef => entry.affix);
}

function reached(bench: Bench, lean: DropLean): boolean {
  return lean.zones.some((zone: string): boolean => bench.subject.visited.includes(zone));
}

function areasFor(bench: Bench, base: ItemBaseDef): readonly DropLean[] {
  if (!bench.content.leaning) return [];
  return bench.content.leans.filter((lean: DropLean): boolean => reached(bench, lean) && leanedWeight(bench.content, base, lean) > base.dropWeight);
}

interface Bare {
  readonly base: ItemBaseDef;
  readonly rarity: RarityDef;
  readonly item: ItemInstance;
  readonly gain: Gain;
}

function bareOf(bench: Bench, base: ItemBaseDef, slot: ItemSlot, level: number): Bare | null {
  const rarity: RarityDef | null = rarityFor(bench, base.power !== null);
  if (rarity === null) return null;
  const item: ItemInstance = { uid: HUNT.uid, base: base.id, rarity: rarity.id, level, affixes: [keepsOwnBase(bench.content, base, level) ? OWN_STATS : SLOT_STATS], ledger: null };
  return keepsStyle(bench, slot, item) ? { base, rarity, item, gain: gainOf(bench.worth({ equipped: wearing(bench.subject.equipped, slot, item) }), bench.now) } : null;
}

function quarryOf(bench: Bench, bare: Bare, slot: ItemSlot): Quarry {
  const lines: readonly AffixDef[] = bestLines(bench, slot, bare.item, bare.rarity);
  const full: ItemInstance = { ...bare.item, affixes: [...bare.item.affixes, ...lines.map((affix: AffixDef): RolledAffix => rolled(affix, bare.item.level))] };
  return { base: bare.base, slot, level: bare.item.level, rarity: bare.rarity, lines, gain: gainOf(bench.worth({ equipped: wearing(bench.subject.equipped, slot, full) }), bench.now), bare: bare.gain, areas: areasFor(bench, bare.base) };
}

export function slotQuarries(bench: Bench, slot: ItemSlot, level: number, most: number = HUNT.bases): readonly Quarry[] {
  return [...bench.content.itemBases.values()]
    .filter((base: ItemBaseDef): boolean => base.slot === slot && base.dropWeight > 0 && base.minLevel <= level)
    .map((base: ItemBaseDef): Bare | null => bareOf(bench, base, slot, level))
    .filter((bare: Bare | null): bare is Bare => bare !== null)
    .toSorted((a: Bare, b: Bare): number => worthOfGain(b.gain) - worthOfGain(a.gain))
    .slice(0, Math.max(HUNT.tried, most))
    .map((bare: Bare): Quarry => quarryOf(bench, bare, slot))
    .filter((quarry: Quarry): boolean => worthOfGain(quarry.gain) >= 1 + HUNT.leastGain)
    .toSorted((a: Quarry, b: Quarry): number => worthOfGain(b.gain) - worthOfGain(a.gain))
    .slice(0, most);
}

export function byWorth(found: readonly Quarry[]): readonly Quarry[] {
  return found.toSorted((a: Quarry, b: Quarry): number => worthOfGain(b.gain) - worthOfGain(a.gain));
}
