import type { SkillTarget, SkillVariant } from './chart-types.ts';
import type { ItemSlot, ModOp, SkillMod, StatId, StatMod } from './types.ts';

export const RARITY_MARKERS = ['none', 'glow', 'shaft'] as const;
export type RarityMarker = (typeof RARITY_MARKERS)[number];

export interface RarityDef {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly marker: RarityMarker;
  readonly weight: number;
  readonly rollScale?: number;
  readonly affixMin: number;
  readonly affixMax: number;
  readonly powers: boolean;
  readonly implicitFloor: boolean;
  readonly wornLimit: number | null;
}

export const ARMOUR_MATERIALS = ['cloth', 'leather', 'mail', 'plate'] as const;
export type ArmourMaterial = (typeof ARMOUR_MATERIALS)[number];

export const WEAPON_KINDS = ['blade', 'axe', 'blunt', 'greatsword', 'crossbow', 'staff'] as const;
export type WeaponKind = (typeof WEAPON_KINDS)[number];

export const GROUND_MODELS = ['held', 'worn', 'bundle', 'pouch'] as const;
export type GroundModel = (typeof GROUND_MODELS)[number];
export const GROUND_KEEPS = ['all', 'left'] as const;
export type GroundKeep = (typeof GROUND_KEEPS)[number];

export interface GroundLook {
  readonly model: GroundModel;
  readonly keep: GroundKeep;
  readonly scale: number;
  readonly flatten: number;
  readonly pitch: number;
  readonly roll: number;
  readonly yawJitter: number;
}

export interface PortalUse {
  readonly type: 'portal';
  readonly channel: number;
  readonly reach: number;
}

export type ItemUse = PortalUse;

export interface ItemBaseDef {
  readonly id: string;
  readonly name: string;
  readonly slot: ItemSlot | null;
  readonly book: string | null;
  readonly keepsake: string | null;
  readonly story: boolean;
  readonly material: ArmourMaterial | null;
  readonly weaponKind: WeaponKind | null;
  readonly icon: string;
  readonly dropWeight: number;
  readonly minLevel: number;
  readonly implicit: readonly StatMod[];
  readonly visual: string | null;
  readonly wear: readonly string[];
  readonly wearByRig?: ReadonlyMap<string, readonly string[]>;
  readonly wornModel: boolean;
  readonly ground: GroundLook;
  readonly power: PowerDef | null;
  readonly variants: readonly SkillVariant[];
  readonly use: ItemUse | null;
  readonly unsellable: boolean;
  readonly stack: number;
}

export const POWER_TRIGGERS = ['hit', 'kill', 'pulse', 'use', 'struck'] as const;
export type PowerTrigger = (typeof POWER_TRIGGERS)[number];
export const POWER_TARGETS = ['any', 'echo'] as const;
export type PowerTarget = (typeof POWER_TARGETS)[number];
export const CAST_ORIGINS = ['target', 'caster'] as const;
export type CastOrigin = (typeof CAST_ORIGINS)[number];

export interface CastEffect {
  readonly type: 'cast';
  readonly skill: string;
  readonly at: CastOrigin;
  readonly weaponShare?: number;
}

export interface BuffEffect {
  readonly type: 'buff';
  readonly stat: StatId;
  readonly op: ModOp;
  readonly value: number;
  readonly duration: number;
  readonly stacks: number;
}

export interface EmpowerLook {
  readonly color: string;
  readonly shade: number;
}

export interface EmpowerEffect {
  readonly type: 'empower';
  readonly skillMods: readonly SkillMod[];
  readonly duration: number;
  readonly look: EmpowerLook | null;
}

export interface FlaskEffect {
  readonly type: 'flask';
  readonly charges: number;
}

export interface RestoreEffect {
  readonly type: 'restore';
  readonly life: number;
  readonly lifeShare?: number;
  readonly mana: number;
}

export type PowerEffect = CastEffect | BuffEffect | EmpowerEffect | FlaskEffect | RestoreEffect;

export interface PowerTriggerDef {
  readonly on: PowerTrigger;
  readonly skill: SkillTarget | null;
  readonly target: PowerTarget;
  readonly every: number;
  readonly cooldown: number;
  readonly effect: PowerEffect;
}

export interface PowerDef {
  readonly family: string;
  readonly text: string;
  readonly skillMods: readonly SkillMod[];
  readonly variants: readonly SkillVariant[];
  readonly triggers: readonly PowerTriggerDef[];
}

export interface FamilyDef {
  readonly id: string;
  readonly name: string;
  readonly complete: number | null;
}

export interface RoadLean {
  readonly from: number;
  readonly below: number;
  readonly floor: string;
  readonly share: number;
}

export interface DropLean {
  readonly id: string;
  readonly name: string;
  readonly zones: readonly string[];
  readonly share: number;
  readonly weapons: readonly string[];
  readonly slots: readonly ItemSlot[];
  readonly families: readonly string[];
  readonly legendary: number;
  readonly road?: RoadLean | null;
}

export const ITEM_STATS = ['damagePercent', 'damageMax', 'attackSpeed', 'critChance', 'critMultiplier', 'maxLife', 'lifeRegen', 'armour', 'stormResist', 'frostResist', 'fireResist', 'shadowResist', 'moveSpeed', 'maxMana', 'manaRegen'] as const;
export type ItemStat = (typeof ITEM_STATS)[number];

export interface AffixDef {
  readonly rollCap?: number;
  readonly legacyPerLevel?: number | null;
  readonly id: string;
  readonly label: string;
  readonly slots: readonly ItemSlot[];
  readonly stat: ItemStat;
  readonly op: ModOp;
  readonly min: number;
  readonly max: number;
  readonly perLevel: number;
  readonly minLevel: number;
}

export interface SlotLine {
  readonly stat: StatId;
  readonly start: number;
  readonly mid: number;
  readonly end: number;
}

export interface ItemScaling {
  readonly middleLevel: number;
  readonly slots: ReadonlyMap<ItemSlot, readonly SlotLine[]>;
  readonly implicitPerLevel: number;
  readonly implicitRatioMax: number;
  readonly heroDamagePercent: number;
}
