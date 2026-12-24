import type { DeepVow, VowTier } from '../../sim/content/vow-types.ts';
import { t } from '../../sim/text/translate.ts';
import { openTiers, swornIn } from '../../sim/world/vow-rules.ts';
import type { World } from '../../sim/world/types.ts';
import { depthRoman } from './run-table-model.ts';

export interface VowChoice {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly sworn: boolean;
}

export interface VowTierView {
  readonly id: string;
  readonly open: boolean;
  readonly heading: string;
  readonly choices: readonly VowChoice[];
}

function heading(tier: VowTier, open: boolean, sworn: DeepVow | null): string {
  const depth: string = depthRoman(tier.depth);
  if (!open) return t('Clear Depth {depth} to swear one of these', { depth });
  return sworn === null ? t('Depth {depth} · Choose a vow', { depth }) : t('Depth {depth} · {vow}', { depth, vow: sworn.name });
}

export function vowTiers(world: World): VowTierView[] {
  const open: readonly VowTier[] = openTiers(world.content, world.run);
  return (world.content.runTable.vows ?? []).map((tier: VowTier): VowTierView => {
    const isOpen: boolean = open.includes(tier);
    const sworn: DeepVow | null = isOpen ? swornIn(tier, world.run) : null;
    return {
      id: tier.id,
      open: isOpen,
      heading: heading(tier, isOpen, sworn),
      choices: tier.choices.map((vow: DeepVow): VowChoice => ({ id: vow.id, name: vow.name, text: vow.text, sworn: vow === sworn })),
    };
  });
}

export function vowsWaiting(world: World): number {
  return openTiers(world.content, world.run).filter((tier: VowTier): boolean => swornIn(tier, world.run) === null).length;
}

export function vowLine(world: World, depth: number): string {
  const next: VowTier | undefined = (world.content.runTable.vows ?? []).find((tier: VowTier): boolean => tier.depth > world.run.bestDepth);
  if (next === undefined) return '';
  return depth >= next.depth ? t('Clear this Depth to open a new choice of vows.') : t('Clear Depth {depth} to open the next choice of vows.', { depth: depthRoman(next.depth) });
}
