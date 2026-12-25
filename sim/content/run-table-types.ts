import type { BossAffinity } from './boss-types.ts';
import type { ModPair } from './rank-types.ts';
import type { VowTier } from './vow-types.ts';
import type { ItemSlot, ItemStat, StatMod } from './types.ts';

export const RUN_PICKS = ['none', 'monster', 'family'] as const;
export type RunPick = (typeof RUN_PICKS)[number];

export const TEMPER_PILLARS = ['edge', 'ward', 'pace', 'fortune'] as const;
export type TemperPillar = (typeof TEMPER_PILLARS)[number];

export interface RunRise {
  readonly monster: string;
  readonly chance: number;
}

export interface RunShape {
  readonly rankChance: number;
  readonly grow: number;
  readonly mods: readonly string[];
  readonly life: number;
  readonly damage: number;
  readonly fill: boolean;
  readonly lean: number;
  readonly rise: RunRise | null;
}

export interface RunReward {
  readonly xp: number;
  readonly gold: number;
  readonly items: number;
  readonly rarity: number;
}

export interface RunCondition {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly price: number;
  readonly danger: number;
  readonly pick: RunPick;
  readonly shape: RunShape;
  readonly reward: RunReward;
  readonly excludes: readonly string[];
}

export interface RunFamily {
  readonly id: string;
  readonly name: string;
  readonly monsters: readonly string[];
}

export interface RunPricing {
  readonly share: number;
  readonly steps: readonly number[];
  readonly round: number;
  readonly least: number;
}

export interface RunDepthsDef {
  readonly baseLevel: number;
  readonly levelStep: number;
  readonly max: number;
  readonly lifePerDepth: number;
  readonly recoveryPerDepth: number;
  readonly maxRecoveryRate: number;
  readonly damagePerDepth: number;
  readonly rankChancePerDepth: number;
  readonly goldPerDepth: number;
  readonly itemsPerDepth: number;
  readonly xpPerDepth: number;
  readonly baseRarity: number;
  readonly rarityPerDepth: number;
  readonly clearShare: number;
  readonly wardenLife: number;
  readonly wardenSize: number;
  readonly clearGoldBase: number;
  readonly clearGoldPerDepth: number;
}

export interface TemperPillarDef {
  readonly id: TemperPillar;
  readonly name: string;
  readonly mods: readonly StatMod[];
}

export interface RunTemperDef {
  readonly maxMarks: number;
  readonly marksPerDepth: number;
  readonly marksPerClear: number;
  readonly pillarMax: number;
  readonly pillars: readonly TemperPillarDef[];
}

export interface ForgeTarget {
  readonly slot: ItemSlot;
  readonly stat: ItemStat;
}

export interface ForgeDef {
  readonly condition: string;
  readonly flag: string;
  readonly value: string;
  readonly rarity: string;
  readonly clock: string;
  readonly attacks: readonly string[];
  readonly interval: number;
  readonly finalInterval: number;
  readonly clockLife: number;
  readonly clockDamage: number;
  readonly wardenLife: number;
  readonly finalLife: number;
  readonly goldPerClock: number;
  readonly guarantee: number;
  readonly targets: readonly ForgeTarget[];
}

export interface WardenBig {
  readonly skill: string;
  readonly below: number;
}

export interface WardenKind {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly affinity: BossAffinity;
  readonly attacks: readonly string[];
  readonly every: number;
  readonly big: WardenBig;
  readonly without: readonly string[];
}

export interface DepthLaw {
  readonly id: string;
  readonly from: number;
  readonly name: string;
  readonly text: string;
  readonly shape: RunShape;
  readonly reward: RunReward;
  readonly leaderItems: number;
}

export const FORK_POWERS = ['smouldering', 'swift', 'brutal', 'unyielding'] as const;

export interface BannerWage {
  readonly gold: number;
  readonly leaderItems: number;
}

export interface BannerPay extends BannerWage {
  readonly power: string;
}

export interface StairDef {
  readonly goldShare: number;
  readonly items: number;
  readonly itemsMore: number;
  readonly mostSteps: number;
  readonly mostItems: number;
  readonly deepFrom: number;
  readonly deepTimes: number;
}

export interface CompanionKind {
  readonly monster: string;
  readonly together: number;
  readonly weight: number;
}

export interface RunCompanions {
  readonly ground: string;
  readonly monsters: readonly CompanionKind[];
}

export interface RunTableDef {
  readonly forge: ForgeDef;
  readonly minLevel: number;
  readonly levels: readonly string[];
  readonly pins: number;
  readonly depths: RunDepthsDef;
  readonly temper: RunTemperDef;
  readonly pricing: RunPricing;
  readonly conditions: readonly RunCondition[];
  readonly laws?: readonly DepthLaw[];
  readonly apart?: readonly ModPair[];
  readonly vows?: readonly VowTier[];
  readonly banners?: readonly BannerPay[];
  readonly wardens?: readonly WardenKind[];
  readonly stair?: StairDef;
  readonly companions?: readonly RunCompanions[];
  readonly families: readonly RunFamily[];
  readonly familyLeast: number;
}
