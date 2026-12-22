import type { Vault } from './regalia.ts';

export const QUEST_STATES = ['locked', 'active', 'done'] as const;
export type QuestState = (typeof QUEST_STATES)[number];

export const OBJECTIVE_STATES = ['pending', 'current', 'done'] as const;
export type ObjectiveState = (typeof OBJECTIVE_STATES)[number];

export const VAULT_STATES = ['here', 'elsewhere', 'twin', 'ready', 'open'] as const;
export type VaultState = (typeof VAULT_STATES)[number];

export interface QuestCondition {
  readonly type: 'quest';
  readonly quest: string;
  readonly is: QuestState;
  readonly not: boolean;
}

export interface ObjectiveCondition {
  readonly type: 'objective';
  readonly quest: string;
  readonly objective: string;
  readonly is: ObjectiveState;
  readonly not: boolean;
}

export interface FlagCondition {
  readonly type: 'flag';
  readonly flag: string;
  readonly is: string | null;
  readonly not: boolean;
}

export interface ShoreCondition {
  readonly type: 'shore';
  readonly depth: number;
  readonly not: boolean;
}

export interface HeroCondition {
  readonly type: 'hero';
  readonly is: string;
  readonly not: boolean;
}

export interface LevelCondition {
  readonly type: 'level';
  readonly atLeast: number;
  readonly not: boolean;
}

export interface VisitedCondition {
  readonly type: 'visited';
  readonly zone: string;
  readonly not: boolean;
}

export interface ZoneCondition {
  readonly type: 'zone';
  readonly is: string;
  readonly not: boolean;
}

export interface HeardCondition {
  readonly type: 'heard';
  readonly id: string;
  readonly not: boolean;
}

export interface DefeatedCondition {
  readonly type: 'defeated';
  readonly monster: string;
  readonly not: boolean;
}

export interface RestraintCondition {
  readonly type: 'restraint';
  readonly atLeast: number;
  readonly not: boolean;
}

export interface GoldCondition {
  readonly type: 'gold';
  readonly atLeast: number;
  readonly not: boolean;
}

export interface BagCondition {
  readonly type: 'bag';
  readonly freeAtMost: number;
  readonly not: boolean;
}

export interface UnidentifiedCondition {
  readonly type: 'unidentified';
  readonly atLeast: number;
  readonly not: boolean;
}

export interface VaultCondition {
  readonly type: 'vault';
  readonly is: VaultState | null;
  readonly form: Vault | null;
  readonly not: boolean;
}

export type Condition = VaultCondition | QuestCondition | ObjectiveCondition | FlagCondition | ShoreCondition | HeroCondition | LevelCondition | VisitedCondition | ZoneCondition | HeardCondition | DefeatedCondition | RestraintCondition | GoldCondition | BagCondition | UnidentifiedCondition;
