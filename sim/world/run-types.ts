import type { TemperPillar } from '../content/run-table-types.ts';

export interface RunPin {
  readonly condition: string;
  readonly pick: string | null;
}

export type TemperRanks = Record<TemperPillar, number>;

export interface RunSetup {
  readonly route?: { readonly layout?: 1 | 2; readonly seed: number; readonly choices: boolean[] };
  readonly zone: string;
  readonly depth: number;
  readonly pins: readonly RunPin[];
}

export interface ForgeClear {
  readonly number: number;
  readonly zone: string;
  readonly depth: number;
  readonly standing: number;
  readonly total: number;
}

export interface Spoils {
  readonly gold: number;
  readonly items: number;
  readonly level: number;
  readonly monster: string;
  readonly rank: string;
  readonly zone: string;
}

export interface Hoard extends Spoils {
  readonly row: number;
}

export interface OwedSpoils extends Spoils {
  readonly from?: number;
}

export interface StairWay {
  readonly zone: string;
  readonly depth: number;
}

export interface LongestRow {
  readonly row: number;
  readonly depth: number;
}

export type HoardLoss = 'fell' | 'late' | 'left';

export interface RunState {
  forge?: readonly ForgeClear[];
  active: RunSetup | null;
  last: RunSetup | null;
  elapsed?: number;
  unlocked?: number;
  vows?: readonly string[];
  stood?: boolean;
  hoard?: Hoard;
  way?: StairWay;
  owed?: OwedSpoils;
  longest?: LongestRow;
  bestDepth: number;
  clears: number;
  temper: TemperRanks;
}

export interface RunTrialState {
  readonly zone: string;
  readonly depth: number;
  progress: number;
  readonly goal: number;
  clocks?: readonly number[];
  nextMark?: number;
  nextAttack?: number;
  attacks?: number;
  bigSpent?: boolean;
  wardenId: number | null;
  wardenName: string | null;
  cleared: boolean;
}

export type RunEnd = 'left' | 'cleared';

export interface SetOutCommand {
  readonly type: 'set_out';
  readonly setup: RunSetup;
  readonly again?: boolean;
}

export interface SwearCommand {
  readonly type: 'swear';
  readonly vow: string;
}

export interface TemperCommand {
  readonly type: 'temper';
  readonly pillar: TemperPillar;
  readonly delta: 1 | -1;
}

export interface TemperResetCommand {
  readonly type: 'temper_reset';
}
