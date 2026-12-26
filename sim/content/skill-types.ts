import type { SkillTarget } from './chart-types.ts';
import type { FieldDelivery, MarkDelivery, ReviveDelivery, SkillEchoing, SkillFlare, SkillTrail } from './combat-types.ts';
import type { NovaSide, SkillMend } from './mend-types.ts';
import type { SummonDelivery } from './minion-types.ts';
import type { AreaDelivery, BeamDelivery, BlinkDelivery, ChainDelivery, SkillShape } from './shape-types.ts';
import type { DamageType } from './stat-types.ts';
import type { SkillVfx } from './vfx-types.ts';

export const SKILL_MOD_FIELDS = ['damagePercent', 'areaPercent', 'rangePercent', 'durationPercent', 'cooldownPercent', 'manaCostPercent', 'knockbackPercent', 'staggerPercent', 'projectiles', 'fan', 'pierce', 'chains', 'chainFalloff', 'momentumCapPercent', 'momentumGracePercent', 'momentumSteadyPercent', 'lifePerHit', 'lifeOnHit', 'leech', 'echo', 'pull', 'spread', 'forkLength'] as const;

export type SkillModField = (typeof SKILL_MOD_FIELDS)[number];

export interface SkillMod {
  readonly target: SkillTarget;
  readonly field: SkillModField;
  readonly value: number;
}

export interface EmpoweredMod {
  readonly field: SkillModField;
  readonly value: number;
}

export interface SkillEmpowerment {
  readonly weapon: string;
  readonly mods: readonly EmpoweredMod[];
}

export const SKILL_CATEGORIES = ['none', 'area', 'single', 'chain', 'charged', 'mark', 'movement', 'defence', 'channel', 'lasting', 'melee', 'root', 'revive'] as const;

export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

export interface ArcDelivery {
  readonly type: 'arc';
  readonly reach: number;
  readonly arcDegrees: number;
}

export interface NovaDelivery {
  readonly type: 'nova';
  readonly radius: number;
  readonly side: NovaSide;
}

export interface ProjectileDelivery {
  readonly oncePerVolley?: boolean;
  readonly sideDamageShare?: number;
  readonly type: 'projectile';
  readonly speed: number;
  readonly radius: number;
  readonly range: number;
  readonly pierce: number;
  readonly count: number;
  readonly fan?: number;
  readonly spreadDegrees: number;
  readonly interval: number;
}

export interface DashDelivery {
  readonly type: 'dash';
  readonly distance: number;
  readonly duration: number;
  readonly invulnerable: number;
  readonly passThrough: boolean;
  readonly steady: boolean;
}

export type Delivery = ArcDelivery | NovaDelivery | ProjectileDelivery | DashDelivery | MarkDelivery | ReviveDelivery | FieldDelivery | ChainDelivery | AreaDelivery | BlinkDelivery | BeamDelivery | SummonDelivery;

export const SKILL_ELEMENTS = ['physical', 'storm', 'frost', 'fire', 'shadow', 'tide'] as const;

export type SkillElement = (typeof SKILL_ELEMENTS)[number];

export interface SkillDamage {
  readonly hitTriggerScale?: number;
  readonly dpsSupport?: {
    readonly startLevel: number;
    readonly perLevel: number;
    readonly limit: number;
    readonly share: number;
    readonly fullAtPowers: number;
  };
  readonly dpsFalloff?: {
    readonly early?: { readonly level: number; readonly threshold: number };
    readonly baseLevel: number;
    readonly threshold: number;
    readonly exponent: number;
    readonly retained: number;
    readonly withHitCasts?: { readonly threshold: number; readonly exponent: number };
  };
  readonly shortfall?: {
    readonly startLevel: number;
    readonly perLevel: number;
    readonly limit: number;
    readonly share: number;
    readonly fullAtPowers?: number;
    readonly channelDps?: { readonly startLevel: number; readonly perLevel: number; readonly limit: number };
  };
  readonly flatPerLevel?: number;
  readonly fullGrowthLevel?: number;
  readonly type: DamageType;
  readonly weaponPercent: number;
  readonly flatMin: number;
  readonly flatMax: number;
}

export interface ComboStep {
  readonly animation: string;
  readonly windup: number;
  readonly recovery: number;
  readonly damageScale: number;
  readonly areaScale: number;
  readonly knockbackScale: number;
  readonly stagger: number;
  readonly shake: number;
  readonly hitStop: number;
}

export interface SkillCombo {
  readonly window: number;
  readonly steps: readonly ComboStep[];
}

export interface SkillDef extends SkillShape, SkillEchoing {
  readonly id: string;
  readonly form: string;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly animation: string;
  readonly empowered: SkillEmpowerment | null;
  readonly manaCost: number;
  readonly cooldown: number;
  readonly windup: number;
  readonly recovery: number;
  readonly scalesWithAttackSpeed: boolean;
  readonly engageRange: number;
  readonly delivery: Delivery;
  readonly damage: SkillDamage;
  readonly element: SkillElement;
  readonly lifeStrike: number;
  readonly knockback: number;
  readonly stagger: number;
  readonly shake: number;
  readonly hitStop: number;
  readonly vfx: SkillVfx;
  readonly category: SkillCategory;
  readonly combo: SkillCombo | null;
  readonly hold: number;
  readonly stun: number;
  readonly lifeOnHit: number;
  readonly leech: number;
  readonly leaves: string | null;
  readonly trail: SkillTrail | null;
  readonly flare: SkillFlare | null;
  readonly mend: SkillMend | null;
}

export interface SkillBinding {
  readonly whenLearned?: boolean;
  readonly skill: string | null;
  readonly bindings: readonly string[];
  readonly label: string;
}

export interface LevelCooldown {
  readonly recoveryPerLevel: number;
  readonly requiresAny: readonly string[];
  readonly skills: readonly string[];
}

export interface SkillCap {
  readonly field: SkillModField;
  readonly min: number | null;
  readonly max: number | null;
}
