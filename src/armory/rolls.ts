import type { AffixDef, Content, ItemSlot, RarityDef } from '../../sim/content/types.ts';
import { affixValue, unlockedAffixes } from '../../sim/items.ts';

export interface RollRange {
  readonly affix: AffixDef;
  readonly low: number;
  readonly high: number;
}

export function ranges(content: Content, slot: ItemSlot, rarity: RarityDef, level: number): RollRange[] {
  if (rarity.affixMax === 0) return [];
  const strength: number = rarity.rollScale ?? 1;
  return unlockedAffixes(content, slot, level).map((affix: AffixDef): RollRange => ({
    affix,
    low: affixValue(affix, level, strength, affix.min),
    high: affixValue(affix, level, strength, affix.min + (affix.max - affix.min) * (1 - 1 / 4294967296)),
  }));
}

export type RollSpot =
  | { readonly kind: 'inside'; readonly at: number }
  | { readonly kind: 'max' }
  | { readonly kind: 'outside' };

export function rollSpot(range: RollRange | undefined, value: number): RollSpot {
  if (range === undefined || value < range.low || value > range.high) return { kind: 'outside' };
  if (value === range.high) return { kind: 'max' };
  return { kind: 'inside', at: (value - range.low) / (range.high - range.low) };
}
