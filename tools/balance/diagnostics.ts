import { must } from '../../test/support.ts';
import type { Fight } from './search-fight.ts';

export const BAND: number = 0.3;
export const SCENARIOS = ['single', 'pack', 'boss', 'ranged'] as const;
export type Scenario = typeof SCENARIOS[number];
type Flag = 'strong' | 'weak' | 'unconfirmed' | 'unavailable';

export interface Diagnosis {
  readonly scenario: Scenario;
  readonly pace: Flag;
  readonly survival: Flag;
  readonly rateRatios: readonly number[];
  readonly lifeDeltas: readonly number[];
  readonly clears: number;
  readonly deaths: number;
  readonly fights: readonly Fight[];
}

interface AlertRow {
  readonly confirmed: readonly string[];
}

export function reportRows<T extends AlertRow>(ranked: readonly T[]): readonly T[] {
  const selected = new Set([...ranked.slice(0, 40), ...ranked.slice(-40)]);
  const alerts: T[] = [];
  const other: T[] = [];
  for (const row of ranked) {
    if (row.confirmed.length > 0 && (selected.has(row) || selected.size < 100)) {
      selected.add(row);
      alerts.push(row);
    } else if (selected.has(row)) other.push(row);
  }
  return [...alerts, ...other];
}

export function median(scores: readonly number[]): number {
  const sorted: number[] = [...scores].toSorted((a: number, b: number): number => a - b);
  const high: number = Math.floor(sorted.length / 2);
  return (must(sorted[high], 'median') + must(sorted[Math.floor((sorted.length - 1) / 2)], 'median')) / 2;
}

export function classify(ratios: readonly number[]): Flag {
  if (ratios.length !== 3 || !ratios.every(Number.isFinite)) throw new Error('Invalid validation sample');
  if (ratios.every((ratio: number): boolean => ratio > 1 + BAND)) return 'strong';
  if (ratios.every((ratio: number): boolean => ratio < 1 - BAND)) return 'weak';
  return 'unconfirmed';
}

export function ratiosOf(samples: readonly number[], reference: readonly number[]): number[] {
  if (samples.length !== reference.length) throw new Error('Unpaired controls');
  if (reference.some((value: number): boolean => value <= 0)) return [];
  return samples.map((value: number, index: number): number => value / must(reference[index], 'reference'));
}

export function diagnose(scenario: Scenario, fights: readonly Fight[], founders: readonly (readonly Fight[])[]): Diagnosis {
  const controls = fights.map((fight: Fight, index: number): Fight[] => founders.map((group: readonly Fight[]): Fight => {
    const control = must(group[index], 'control');
    if (control.seed !== fight.seed || control.monster !== fight.monster) throw new Error('Unpaired encounter');
    return control;
  }));
  const rateRatios = ratiosOf(fights.map((trial: Fight): number => trial.rate), controls.map((group: Fight[]): number => median(group.map((trial: Fight): number => trial.rate))));
  const lifeDeltas = fights.map((trial: Fight, index: number): number => trial.remainingLife - median(must(controls[index], 'controls').map((control: Fight): number => control.remainingLife)));
  return {
    scenario, fights, rateRatios, lifeDeltas,
    pace: rateRatios.length === 0 ? 'unavailable' : classify(rateRatios),
    survival: classify(lifeDeltas.map((delta: number): number => 1 + delta)),
    clears: fights.filter((trial: Fight): boolean => trial.clear).length,
    deaths: fights.filter((trial: Fight): boolean => trial.remainingLife === 0).length,
  };
}
