import type { StairDef } from '../content/run-table-types.ts';
import type { Hoard, HoardLoss, LongestRow, OwedSpoils, RunState, Spoils } from './run-types.ts';
import type { World } from './types.ts';

export interface HoardGain {
  readonly gold: number;
  readonly items: number;
}

export function hoardGain(stair: StairDef, row: number, depth: number, victory: number): HoardGain {
  const step: number = Math.min(row - 1, stair.mostSteps);
  if (step <= 0) return { gold: 0, items: 0 };
  const times: number = depth >= stair.deepFrom ? stair.deepTimes : 1;
  return { gold: Math.round(victory * stair.goldShare * step * times), items: (stair.items + (step - 1) * stair.itemsMore) * times };
}

export function hoardHolds(hoard: HoardGain): boolean {
  return hoard.gold > 0 || hoard.items > 0;
}

export function withoutBeat(owed: OwedSpoils): OwedSpoils {
  const { from: _from, ...spoils } = owed;
  return spoils;
}

export function leftBehind(run: RunState): RunState {
  const { hoard: _hoard, ...rest } = run;
  return { ...rest, active: null };
}

export function growHoard(stair: StairDef, held: Hoard | undefined, depth: number, victory: number, from: Pick<Spoils, 'level' | 'monster' | 'rank' | 'zone'>): Hoard {
  const row: number = (held?.row ?? 0) + 1;
  const gain: HoardGain = hoardGain(stair, row, depth, victory);
  return { ...from, row, gold: (held?.gold ?? 0) + gain.gold, items: Math.min(stair.mostItems, (held?.items ?? 0) + gain.items) };
}

export function longerRow(best: LongestRow | undefined, row: number, depth: number): boolean {
  return best === undefined || row > best.row || (row === best.row && depth > best.depth);
}

export function restartRow(world: World): void {
  const hoard: Hoard | undefined = world.run.hoard;
  if (hoard === undefined || !hoardHolds(hoard)) return;
  loseHoard(world, 'fell');
  world.run.hoard = { ...hoard, row: 1, gold: 0, items: 0 };
}

export function loseHoard(world: World, why: HoardLoss): void {
  const hoard: Hoard | undefined = world.run.hoard;
  if (hoard === undefined) return;
  delete world.run.hoard;
  if (hoardHolds(hoard)) world.events.push({ type: 'hoard_lost', row: hoard.row, why });
}
