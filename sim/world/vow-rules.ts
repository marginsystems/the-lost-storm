import type { DeepVow, VowTier } from '../content/vow-types.ts';
import type { Content, StatMod } from '../content/types.ts';
import type { PowerState } from './power-types.ts';
import type { RunState } from './run-types.ts';

export function openTiers(content: Content, run: Pick<RunState, 'bestDepth'>): VowTier[] {
  return (content.runTable.vows ?? []).filter((tier: VowTier): boolean => run.bestDepth >= tier.depth);
}

export function swornIn(tier: VowTier, run: Pick<RunState, 'vows'>): DeepVow | null {
  return tier.choices.find((vow: DeepVow): boolean => run.vows?.includes(vow.id) === true) ?? null;
}

export function swornVows(content: Content, run: Pick<RunState, 'bestDepth' | 'vows'>): DeepVow[] {
  return openTiers(content, run).flatMap((tier: VowTier): DeepVow[] => {
    const vow: DeepVow | null = swornIn(tier, run);
    return vow === null ? [] : [vow];
  });
}

export function vowMods(powers: Pick<PowerState, 'sworn'>): StatMod[] {
  return (powers.sworn ?? []).flatMap((vow: DeepVow): readonly StatMod[] => vow.statMods);
}

export function sameVows(one: readonly DeepVow[], other: readonly DeepVow[]): boolean {
  return one.length === other.length && one.every((vow: DeepVow, index: number): boolean => vow === other[index]);
}

export function readVows(content: Content, value: unknown, bestDepth: number): string[] {
  if (!Array.isArray(value)) return [];
  const names: readonly unknown[] = value;
  const vows: readonly string[] = names.filter((name: unknown): name is string => typeof name === 'string');
  return swornVows(content, { bestDepth, vows }).map((vow: DeepVow): string => vow.id);
}

export function openedBy(content: Content, before: number, after: number): VowTier | null {
  return (content.runTable.vows ?? []).findLast((tier: VowTier): boolean => tier.depth > before && tier.depth <= after) ?? null;
}
