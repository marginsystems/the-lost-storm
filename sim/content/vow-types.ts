import type { PowerTriggerDef } from './item-types.ts';
import type { StatMod } from './types.ts';

export interface DeepVow {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly statMods: readonly StatMod[];
  readonly triggers: readonly PowerTriggerDef[];
  readonly standsUp: number;
}

export interface VowTier {
  readonly id: string;
  readonly depth: number;
  readonly choices: readonly DeepVow[];
}
