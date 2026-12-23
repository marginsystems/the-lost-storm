import type { FlagCondition } from './condition-types.ts';
import type { SkillUnlock } from './shape-types.ts';
import type { LevelCooldown, SkillBinding, SkillCap } from './skill-types.ts';
import type { ResistanceRules, StatBlock, StatCap, StatMod } from './stat-types.ts';
import type { XpCurve } from './xp-types.ts';

export interface FirstDropDef {
  readonly flag: string;
  readonly rarity: string;
}

export type NameStyle = 'man' | 'woman';

export const NAME_STYLES: readonly NameStyle[] = ['man', 'woman'];

export interface HeroDef {
  readonly id: string;
  readonly name: string;
  readonly rig: string;
  readonly names: NameStyle;
  readonly voice: string;
}

export interface PlayerBoonDef {
  readonly id: string;
  readonly name: string;
  readonly when: readonly FlagCondition[];
  readonly statMods: readonly StatMod[];
  readonly legendaryWeight: number;
}

export interface PlayerDef {
  readonly hero: HeroDef;
  readonly heroes: readonly HeroDef[];
  readonly radius: number;
  readonly baseStats: StatBlock;
  readonly perLevel: readonly StatMod[];
  readonly boons: readonly PlayerBoonDef[];
  readonly levelCooldown: LevelCooldown;
  readonly skillBar: readonly SkillBinding[];
  readonly skillBook: readonly SkillUnlock[];
  readonly xp: XpCurve;
  readonly startingItems: readonly string[];
  readonly dressedFlag: string;
  readonly firstDrop: FirstDropDef;
  readonly neverWears: readonly string[];
  readonly unarmedVisual: string | null;
  readonly tint: string;
  readonly color: string;
  readonly gear: readonly string[];
  readonly inventorySize: number;
  readonly pickupRadius: number;
  readonly pickupAim: number;
  readonly rootGrace: number;
  readonly knockGrace: number;
  readonly turnRate: number;
  readonly walkTurnRate: number;
  readonly strikeTurnRate: number;
  readonly goldMagnetRadius: number;
  readonly respawnDelay: number;
  readonly respawnInvulnerability: number;
  readonly deathPenalty: DeathPenalty;
  readonly resistance: ResistanceRules;
  readonly caps: readonly StatCap[];
  readonly skillCaps: readonly SkillCap[];
  readonly manaShows: ManaShows;
}

export const MANA_SHOWS = ['costly_skill', 'always'] as const;

export type ManaShows = (typeof MANA_SHOWS)[number];

export interface DeathPenalty {
  readonly minLevel: number;
  readonly xpPercent: number;
}
