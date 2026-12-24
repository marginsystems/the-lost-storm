import type { SkillTreeNodeDef } from '../content/types.ts';
import { TEMPER_PILLARS } from '../content/run-table-types.ts';
import type { TemperPillar } from '../content/run-table-types.ts';
import { canAllocate, findNode, placeLinks } from '../progression.ts';
import { heldGroup, placeBound, placeLive } from '../weapons.ts';
import { availableMarks } from '../world/run-temper.ts';
import type { TemperRanks } from '../world/run-types.ts';
import { gainOf, scoreOf } from './scale.ts';
import type { Bench, Gain, Worth } from './scale.ts';

export const SPEND = { reach: 3, most: 8, leastGain: 0.002, marksGain: 0.001 } as const;

export interface PointPlan {
  readonly unspent: number;
  readonly places: readonly SkillTreeNodeDef[];
  readonly gain: Gain;
  readonly idle: readonly SkillTreeNodeDef[];
}

export interface MarkPlan {
  readonly unspent: number;
  readonly now: TemperRanks;
  readonly best: TemperRanks;
  readonly gain: Gain;
}

interface Route {
  readonly ids: readonly string[];
  readonly each: number;
}

function routesFrom(bench: Bench, held: readonly string[], points: number): readonly (readonly string[])[] {
  const links: ReadonlyMap<string, readonly string[]> = placeLinks(bench.content);
  const seen: Set<string> = new Set<string>(held);
  const routes: (readonly string[])[] = [];
  let edge: readonly (readonly string[])[] = [[]];
  for (let step: number = 1; step <= Math.min(points, SPEND.reach); step += 1) {
    const next: (readonly string[])[] = [];
    for (const route of edge) {
      const last: string | undefined = route.at(-1);
      const taken: readonly string[] = [...held, ...route];
      const near: readonly string[] = last === undefined ? (held.length === 0 ? bench.content.skillTree.map((node: SkillTreeNodeDef): string => node.id) : held.flatMap((id: string): readonly string[] => links.get(id) ?? [])) : (links.get(last) ?? []);
      for (const id of near) {
        if (seen.has(id) || !canAllocate(bench.content, taken, 1, id)) continue;
        seen.add(id);
        next.push([...route, id]);
      }
    }
    routes.push(...next);
    edge = next;
  }
  return routes;
}

function bestRoute(bench: Bench, held: readonly string[], points: number): Route | null {
  const before: number = scoreOf(bench.worth({ allocated: held }), 'balanced');
  return routesFrom(bench, held, points).reduce<Route | null>((best: Route | null, ids: readonly string[]): Route | null => {
    const each: number = (scoreOf(bench.worth({ allocated: [...held, ...ids] }), 'balanced') - before) / ids.length;
    return each > SPEND.leastGain && (best === null || each > best.each) ? { ids, each } : best;
  }, null);
}

function idlePlaces(bench: Bench): readonly SkillTreeNodeDef[] {
  const held: string | null = heldGroup(bench.content, bench.subject.equipped);
  return bench.content.skillTree.filter((node: SkillTreeNodeDef): boolean => bench.subject.allocated.includes(node.id) && placeBound(node) && !placeLive(node, held));
}

export function* pointSteps(bench: Bench): Generator<void, PointPlan, void> {
  const unspent: number = bench.subject.skillPoints;
  let left: number = Math.min(unspent, SPEND.most);
  const start: number = bench.subject.allocated.length;
  const held: string[] = [...bench.subject.allocated];
  while (left > 0) {
    const route: Route | null = bestRoute(bench, held, left);
    if (route === null) break;
    held.push(...route.ids);
    left -= route.ids.length;
    yield;
  }
  const places: readonly SkillTreeNodeDef[] = held.slice(start).flatMap((id: string): SkillTreeNodeDef[] => {
    const node: SkillTreeNodeDef | null = findNode(bench.content, id);
    return node === null ? [] : [node];
  });
  return { unspent, places, gain: gainOf(bench.worth({ allocated: held }), bench.now), idle: idlePlaces(bench) };
}

export function pointPlan(bench: Bench): PointPlan {
  const steps: Generator<void, PointPlan, void> = pointSteps(bench);
  let step: IteratorResult<void, PointPlan> = steps.next();
  while (step.done !== true) step = steps.next();
  return step.value;
}

function shifted(temper: TemperRanks, to: TemperPillar, from: TemperPillar | null): TemperRanks {
  const added: TemperRanks = { ...temper, [to]: temper[to] + 1 };
  return from === null ? added : { ...added, [from]: added[from] - 1 };
}

function bestShift(bench: Bench, temper: TemperRanks, free: number): TemperRanks | null {
  const most: number = bench.content.runTable.temper.pillarMax;
  const before: number = scoreOf(bench.worth({ temper }), 'balanced');
  let best: { readonly temper: TemperRanks; readonly score: number } | null = null;
  for (const to of TEMPER_PILLARS) {
    if (temper[to] >= most) continue;
    const sources: readonly (TemperPillar | null)[] = free > 0 ? [null] : TEMPER_PILLARS.filter((pillar: TemperPillar): boolean => pillar !== to && temper[pillar] > 0);
    for (const from of sources) {
      const next: TemperRanks = shifted(temper, to, from);
      const score: number = scoreOf(bench.worth({ temper: next }), 'balanced');
      if (score - before > SPEND.marksGain && (best === null || score > best.score)) best = { temper: next, score };
    }
  }
  return best?.temper ?? null;
}

export function markPlan(bench: Bench): MarkPlan {
  const now: TemperRanks = bench.subject.run.temper;
  const unspent: number = availableMarks(bench.content.runTable.temper, bench.subject.run);
  let best: TemperRanks = now;
  let free: number = unspent;
  for (let step: number = 0; step < bench.content.runTable.temper.maxMarks; step += 1) {
    const next: TemperRanks | null = bestShift(bench, best, free);
    if (next === null) break;
    best = next;
    free = Math.max(0, free - 1);
  }
  const worth: Worth = bench.worth({ temper: best });
  return { unspent, now, best, gain: gainOf(worth, bench.now) };
}
