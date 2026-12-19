import type { SkillVariant } from './chart-types.ts';
import type { PowerTriggerDef } from './item-types.ts';
import type { SkillMod } from './skill-types.ts';
import type { StatMod } from './stat-types.ts';

export const STANCES = ['moving', 'still', 'low_life', 'full_life'] as const;

export type Stance = (typeof STANCES)[number];

export interface StanceMod {
  readonly when: Stance;
  readonly statMods: readonly StatMod[];
}

export interface PlaceMastery {
  readonly statMods: readonly StatMod[];
  readonly skillMods: readonly SkillMod[];
}

export const TREE_NODE_KINDS = ['minor', 'notable', 'keystone'] as const;

export type TreeNodeKind = (typeof TREE_NODE_KINDS)[number];

export interface SkillTreeNodeDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly kind: TreeNodeKind;
  readonly path: string;
  readonly column: number;
  readonly row: number;
  readonly requires: readonly string[];
  readonly statMods: readonly StatMod[];
  readonly skillMods: readonly SkillMod[];
  readonly variants: readonly SkillVariant[];
  readonly unlock: string | null;
  readonly weapon: string | null;
  readonly triggers: readonly PowerTriggerDef[];
  readonly stances: readonly StanceMod[];
  readonly cluster: string | null;
  readonly common: string | null;
  readonly specialty: string | null;
  readonly mastery: PlaceMastery | null;
}
