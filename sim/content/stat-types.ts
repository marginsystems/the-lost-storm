export const STAT_IDS = [
  'maxLife',
  'maxMana',
  'lifeRegen',
  'manaRegen',
  'damageMin',
  'damageMax',
  'damagePercent',
  'attackSpeed',
  'critChance',
  'critMultiplier',
  'moveSpeed',
  'armour',
  'goldFind',
  'stormResist',
  'frostResist',
  'fireResist',
  'shadowResist',
] as const;

export type StatId = (typeof STAT_IDS)[number];

export type StatBlock = Record<StatId, number>;

export const MOD_OPS = ['add', 'percent'] as const;

export type ModOp = (typeof MOD_OPS)[number];

export interface StatMod {
  readonly stat: StatId;
  readonly op: ModOp;
  readonly value: number;
}

export const RESISTED_TYPES = ['storm', 'frost', 'fire', 'shadow'] as const;

export const DAMAGE_TYPES = ['physical', ...RESISTED_TYPES] as const;

export type DamageType = (typeof DAMAGE_TYPES)[number];

export type ResistedType = Exclude<DamageType, 'physical'>;

export interface StatCap {
  readonly stat: StatId;
  readonly max: number;
}

export interface ArmourScale {
  readonly at: number;
  readonly from: number;
  readonly perLevel: number;
}

export interface ResistanceRules {
  readonly armourKnee: number;
  readonly armourCap: number;
  readonly armourScale: ArmourScale;
  readonly cap: number;
  readonly floor: number;
  readonly tierPenalty: number;
}
