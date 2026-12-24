import { ITEM_SLOTS } from '../content/types.ts';
import type { Content, ItemSlot, SkillTreeNodeDef, StatBlock } from '../content/types.ts';
import { boonStatMods } from '../boons.ts';
import { armourReduction, uncappedStats } from '../stats.ts';
import { temperMods } from '../world/run-temper.ts';
import type { ItemInstance } from '../world/types.ts';
import { byWorth, dropLevel, lineWorths, slotQuarries } from './hunt.ts';
import type { DropLevel, LineWorth, Quarry } from './hunt.ts';
import { bestPerSlot, ownedGear, planFor, readOwned, unreadGear } from './owned.ts';
import type { OwnedReading, Plan, Unread } from './owned.ts';
import { AIMS, gainOf, openBench } from './scale.ts';
import type { AuditPlace, AuditSubject, Bench, Gain, Worth } from './scale.ts';
import { markPlan, pointSteps } from './spend.ts';
import type { MarkPlan, PointPlan } from './spend.ts';

export const AUDIT = { readPerStep: 25 } as const;

export interface WornPiece {
  readonly slot: ItemSlot;
  readonly item: ItemInstance | null;
}

export interface FullPlan extends Plan {
  readonly withSpending: Gain;
}

export interface GearAudit {
  readonly place: AuditPlace;
  readonly now: Worth;
  readonly stacked: StatBlock;
  readonly armourCut: number;
  readonly worn: readonly WornPiece[];
  readonly plans: readonly FullPlan[];
  readonly owned: readonly OwnedReading[];
  readonly otherStyles: readonly OwnedReading[];
  readonly unread: readonly Unread[];
  readonly points: PointPlan;
  readonly marks: MarkPlan;
  readonly drops: DropLevel;
  readonly lines: readonly LineWorth[];
  readonly quarries: readonly Quarry[];
}

function stackedStats(content: Content, subject: AuditSubject): StatBlock {
  return uncappedStats(content, subject.level, subject.equipped, subject.allocated, [...temperMods(content.runTable.temper, subject.run.temper), ...boonStatMods(content, subject.flags)]);
}

function fullPlan(bench: Bench, plan: Plan, points: PointPlan, marks: MarkPlan): FullPlan {
  const allocated: readonly string[] = [...bench.subject.allocated, ...points.places.map((node: SkillTreeNodeDef): string => node.id)];
  return { ...plan, withSpending: gainOf(bench.worth({ equipped: plan.equipped, allocated, temper: marks.best }), bench.now) };
}

export function* auditSteps(content: Content, subject: AuditSubject): Generator<void, GearAudit, void> {
  const bench: Bench = openBench(content, subject);
  const readings: OwnedReading[] = [];
  for (const entry of ownedGear(bench)) {
    readings.push(readOwned(bench, entry));
    if (readings.length % AUDIT.readPerStep === 0) yield;
  }
  yield;
  const plans: Plan[] = [];
  for (const aim of AIMS) {
    plans.push(planFor(bench, readings, aim));
    yield;
  }
  const points: PointPlan = yield* pointSteps(bench);
  yield;
  const marks: MarkPlan = markPlan(bench);
  yield;
  const drops: DropLevel = dropLevel(bench);
  const lines: readonly LineWorth[] = lineWorths(bench, drops.level);
  yield;
  const found: Quarry[] = [];
  for (const slot of ITEM_SLOTS) {
    found.push(...slotQuarries(bench, slot, drops.level));
    yield;
  }
  return {
    place: bench.place,
    now: bench.now,
    stacked: stackedStats(content, subject),
    armourCut: armourReduction(bench.now.stats.armour, content.player.resistance, bench.place.level),
    worn: ITEM_SLOTS.map((slot: ItemSlot): WornPiece => ({ slot, item: subject.equipped[slot] })),
    plans: plans.map((plan: Plan): FullPlan => fullPlan(bench, plan, points, marks)),
    owned: bestPerSlot(readings),
    otherStyles: readings.filter((entry: OwnedReading): boolean => !entry.fits),
    unread: unreadGear(bench),
    points,
    marks,
    drops,
    lines,
    quarries: byWorth(found),
  };
}

export function auditGear(content: Content, subject: AuditSubject): GearAudit {
  const steps: Generator<void, GearAudit, void> = auditSteps(content, subject);
  let step: IteratorResult<void, GearAudit> = steps.next();
  while (step.done !== true) step = steps.next();
  return step.value;
}
