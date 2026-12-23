export interface LootShowing {
  readonly all: boolean;
  readonly near: boolean;
  readonly find: boolean;
  readonly rank: number;
  readonly shownRank: number;
  readonly inView: boolean;
}

export function lootShown(showing: LootShowing): boolean {
  return showing.find || showing.rank >= showing.shownRank || showing.near || (showing.all && showing.inView);
}

export const LABEL_WAIT: number = 0.5;

export function labelRisen(age: number, find: boolean): boolean {
  return find || age >= LABEL_WAIT;
}

export type LabelTier = 'plain' | 'fine' | 'great' | 'mighty';

const TIERS: readonly LabelTier[] = ['plain', 'fine', 'great', 'mighty'];

export function labelTier(rank: number): LabelTier {
  return TIERS[Math.min(TIERS.length - 1, Math.max(0, rank))] ?? 'plain';
}

export function pilesFold(all: boolean): boolean {
  return !all;
}
