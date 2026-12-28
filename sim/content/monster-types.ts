import type { BossDef, PieceStrikes } from './boss-types.ts';
import type { AlarmDef, AmbushBehaviour, BodyCrust, DormantDef, GuardDef, MonsterElement, MonsterPoise, MonsterTrail, StalkerBehaviour, SummonDef, SwarmBehaviour } from './combat-types.ts';
import type { MonsterRank } from './rank-types.ts';
import type { Crest, MantleCut } from './regalia.ts';

export interface ChaserBehaviour {
  readonly type: 'chaser';
}

export interface RangedBehaviour {
  readonly type: 'ranged';
  readonly preferredRange: number;
  readonly retreatRange: number;
  readonly lead: number;
}

export interface FixedBehaviour {
  readonly type: 'fixed';
  readonly sealed: boolean;
  readonly collateral: number;
  readonly strikes: PieceStrikes | null;
}

export type MonsterBehaviour = ChaserBehaviour | RangedBehaviour | StalkerBehaviour | SwarmBehaviour | AmbushBehaviour | FixedBehaviour;

export interface MonsterLoot {
  readonly goldChance: number;
  readonly goldMin: number;
  readonly goldMax: number;
  readonly itemChance: number;
}

export const BODY_MATERIALS = ['flesh', 'bone', 'hide', 'chitin', 'armour'] as const;

export type BodyMaterial = (typeof BODY_MATERIALS)[number];

export interface MonsterDef {
  readonly crest?: { readonly form: Crest; readonly gem: string; readonly metal: string };
  readonly mantle?: MantleCut;
  readonly id: string;
  readonly name: string;
  readonly rig: string;
  readonly bodyMaterial: BodyMaterial;
  readonly scale: number;
  readonly radius: number;
  readonly life: number;
  readonly scalesLife: boolean;
  readonly damageMin: number;
  readonly damageMax: number;
  readonly moveSpeed: number;
  readonly xp: number;
  readonly aggroRadius: number;
  readonly behaviour: MonsterBehaviour;
  readonly skill: string;
  readonly loot: MonsterLoot;
  readonly color: string;
  readonly tint: string;
  readonly gear: readonly string[];
  readonly wear: readonly string[];
  readonly boss: BossDef | null;
  readonly poise: MonsterPoise;
  readonly guard: GuardDef | null;
  readonly deathSkill: string | null;
  readonly summon: SummonDef | null;
  readonly mods: readonly string[];
  readonly faction: string;
  readonly dormant: DormantDef | null;
  readonly alarm: AlarmDef | null;
  readonly support: string | null;
  readonly barks: readonly string[];
  readonly regen: number;
  readonly element: MonsterElement | null;
  readonly trail: MonsterTrail | null;
  readonly rank: MonsterRank | null;
  readonly heatproof: boolean;
  readonly crust: BodyCrust | null;
  readonly shed: number;
  readonly innerColor?: string;
}

export interface ScalingRamp {
  readonly from: number;
  readonly to: number;
  readonly lifePerLevel: number;
  readonly damagePerLevel: number;
}

export interface ScalingPoint {
  readonly level: number;
  readonly times: number;
}

export interface XpBeyond {
  readonly from: number;
  readonly growth: number;
  readonly lift: number;
}

export interface MonsterScaling {
  readonly lifePerLevel: number;
  readonly damagePerLevel: number;
  readonly xpPerLevel: number;
  readonly xpBeyond: XpBeyond | null;
  readonly ramp: ScalingRamp | null;
  readonly lifeTimes: readonly ScalingPoint[];
}
