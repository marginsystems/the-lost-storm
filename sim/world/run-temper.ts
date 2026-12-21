import type { RunTemperDef, TemperPillar } from '../content/run-table-types.ts';
import { TEMPER_PILLARS } from '../content/run-table-types.ts';
import type { StatMod } from '../content/types.ts';
import type { RunState, TemperRanks } from './run-types.ts';
import type { World } from './types.ts';

export function emptyTemper(): TemperRanks {
  return { edge: 0, ward: 0, pace: 0, fortune: 0 };
}

export function copyTemper(temper: TemperRanks): TemperRanks {
  return { edge: temper.edge, ward: temper.ward, pace: temper.pace, fortune: temper.fortune };
}

export function earnedMarks(def: RunTemperDef, bestDepth: number, clears: number): number {
  const raw: number = Math.max(0, bestDepth) * def.marksPerDepth + Math.max(0, clears) * def.marksPerClear;
  return Math.min(def.maxMarks, Math.floor(raw));
}

export function spentMarks(temper: TemperRanks): number {
  return TEMPER_PILLARS.reduce((sum: number, pillar: TemperPillar): number => sum + temper[pillar], 0);
}

export function availableMarks(def: RunTemperDef, run: RunState): number {
  return Math.max(0, earnedMarks(def, run.bestDepth, run.clears) - spentMarks(run.temper));
}

export function clampTemper(def: RunTemperDef, raw: TemperRanks, budget: number): TemperRanks {
  const out: TemperRanks = emptyTemper();
  let remaining: number = Math.max(0, Math.floor(budget));
  for (const pillar of TEMPER_PILLARS) {
    const value: number = Math.max(0, Math.min(def.pillarMax, Math.floor(raw[pillar]), remaining));
    out[pillar] = value;
    remaining -= value;
  }
  return out;
}

export function temperMods(def: RunTemperDef, temper: TemperRanks): StatMod[] {
  const mods: StatMod[] = [];
  for (const pillar of def.pillars) {
    const rank: number = Math.max(0, Math.min(def.pillarMax, temper[pillar.id]));
    if (rank <= 0) continue;
    for (const mod of pillar.mods) mods.push({ ...mod, value: mod.value * rank });
  }
  return mods;
}

export function applyTemper(world: World, pillar: TemperPillar, delta: 1 | -1): boolean {
  if (world.service?.kind !== 'descent') return false;
  const def: RunTemperDef = world.content.runTable.temper;
  const current: number = world.run.temper[pillar];
  if (delta > 0) {
    if (current >= def.pillarMax || availableMarks(def, world.run) <= 0) return false;
    world.run.temper[pillar] = current + 1;
    return true;
  }
  if (current <= 0) return false;
  world.run.temper[pillar] = current - 1;
  return true;
}

export function clearTemper(world: World): boolean {
  if (world.service?.kind !== 'descent' || spentMarks(world.run.temper) === 0) return false;
  world.run.temper = emptyTemper();
  return true;
}
