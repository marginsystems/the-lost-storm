import type { DepthLaw, RunCondition, RunDepthsDef, RunReward, RunRise, RunShape } from '../content/run-table-types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { bannersPaid } from './banner-pay.ts';
import { lawAt } from './depth-law.ts';
import { pickChoices } from './run-picks.ts';
import type { PickChoice } from './run-picks.ts';
import type { ModPair, RankModChoice } from '../content/rank-types.ts';
import { copyTemper, emptyTemper } from './run-temper.ts';
import type { RunEnd, RunPin, RunSetup, RunState } from './run-types.ts';
import { loseHoard, withoutBeat } from './run-hoard.ts';
import type { World } from './types.ts';

export interface PinnedCondition {
  readonly condition: RunCondition;
  readonly pick: string | null;
}

export interface RunShaping {
  readonly rankChance: number;
  readonly grow: number;
  readonly mods: readonly string[];
  readonly life: number;
  readonly damage: number;
  readonly fill: readonly string[];
  readonly rise: RunRise | null;
  readonly leaderItems?: number;
}

export interface DepthPressure {
  readonly level: number;
  readonly life: number;
  readonly damage: number;
  readonly rankChance: number;
}

export const NO_REWARD: RunReward = { xp: 0, gold: 0, items: 0, rarity: 0 };

export const LADDER = {
  limit: 480, death: 15, maxSkip: 5, fast: 120, quick: 240, steady: 360, quickSkip: 3, steadySkip: 2, levelCap: 80, initial: 10,
  lifeGrowth: 1.04, damageGrowth: 1.013, deep: 30, deepLife: 1.02, deepDamage: 1.02, rewardSlope: 0.1,
} as const;

export function clockSeconds(seconds: number): number {
  return Math.round(seconds * 1000000) / 1000000;
}

export function depthAdvance(seconds: number): number {
  const elapsed = clockSeconds(seconds);
  if (elapsed < LADDER.fast) return LADDER.maxSkip;
  if (elapsed < LADDER.quick) return LADDER.quickSkip;
  if (elapsed < LADDER.steady) return LADDER.steadySkip;
  return elapsed < LADDER.limit ? 1 : 0;
}

export function paceTarget(depths: RunDepthsDef, depth: number, elapsed: number): number {
  return Math.min(depths.max, depth + depthAdvance(elapsed));
}

export function runElapsed(run: RunState): number {
  return run.elapsed ?? 0;
}

export function tickDescent(run: RunState, seconds: number): void {
  if (run.active !== null) run.elapsed = Math.min(LADDER.limit, runElapsed(run) + seconds);
}

const DEPTH_DANGER_WEIGHT: number = 0.5;

export function clampDepth(depths: RunDepthsDef, depth: number): number {
  const whole: number = Number.isFinite(depth) ? Math.floor(depth) : 1;
  return Math.max(1, Math.min(depths.max, whole));
}

export function depthLevel(depths: RunDepthsDef, depth: number): number {
  return Math.min(LADDER.levelCap, depths.baseLevel + (clampDepth(depths, depth) - 1) * depths.levelStep);
}

export function maxUnlockedDepth(content: Content, run: RunState): number {
  return Math.min(content.runTable.depths.max, Math.max(1, run.bestDepth, run.unlocked ?? run.bestDepth + 1));
}

export function depthPressure(depths: RunDepthsDef, depth: number): DepthPressure {
  const current = clampDepth(depths, depth);
  const step = Math.min(current, LADDER.initial) - 1;
  const deep = Math.max(0, current - LADDER.deep);
  const extra = current - step - 1 - deep;
  return {
    level: depthLevel(depths, depth),
    life: extra === 0 ? step * depths.lifePerDepth : (1 + step * depths.lifePerDepth) * LADDER.lifeGrowth ** extra * LADDER.deepLife ** deep - 1,
    damage: extra === 0 ? step * depths.damagePerDepth : (1 + step * depths.damagePerDepth) * LADDER.damageGrowth ** extra * LADDER.deepDamage ** deep - 1,
    rankChance: step * depths.rankChancePerDepth,
  };
}

export function depthReward(depths: RunDepthsDef, depth: number): RunReward {
  const current = clampDepth(depths, depth);
  const step = Math.min(current, LADDER.initial) - 1 + Math.max(0, current - LADDER.initial) * LADDER.rewardSlope;
  return {
    xp: step * depths.xpPerDepth,
    gold: step * depths.goldPerDepth,
    items: step * depths.itemsPerDepth,
    rarity: Math.min(1, depths.baseRarity + step * depths.rarityPerDepth),
  };
}

export function depthDanger(depths: RunDepthsDef, depth: number): number {
  const pressure = depthPressure(depths, depth);
  return (pressure.life + pressure.damage) * DEPTH_DANGER_WEIGHT;
}

export function emptyRun(): RunState {
  return { active: null, last: null, bestDepth: 0, clears: 0, temper: emptyTemper() };
}

export function copySetup(setup: RunSetup): RunSetup {
  return { ...(setup.route === undefined ? {} : { route: { ...setup.route, choices: [...setup.route.choices] } }), zone: setup.zone, depth: setup.depth, pins: setup.pins.map((pin: RunPin): RunPin => ({ condition: pin.condition, pick: pin.pick })) };
}

export function copyRun(run: RunState): RunState {
  return {
    active: run.active === null ? null : copySetup(run.active),
    last: run.last === null ? null : copySetup(run.last),
    ...(run.active !== null ? { elapsed: runElapsed(run) } : {}),
    ...(run.unlocked === undefined ? {} : { unlocked: run.unlocked }),
    ...(run.vows === undefined ? {} : { vows: [...run.vows] }),
    ...(run.active !== null && run.stood === true ? { stood: true } : {}),
    ...(run.hoard === undefined ? {} : { hoard: { ...run.hoard } }),
    ...(run.owed === undefined ? {} : { owed: withoutBeat(run.owed) }),
    ...(run.longest === undefined ? {} : { longest: { ...run.longest } }),
    bestDepth: run.bestDepth,
    clears: run.clears,
    ...(run.forge === undefined ? {} : { forge: run.forge.map((entry) => ({ ...entry })) }),
    temper: copyTemper(run.temper),
  };
}

export function pinned(content: Content, pins: readonly RunPin[]): PinnedCondition[] {
  return pins.flatMap((pin: RunPin): PinnedCondition[] => {
    const condition: RunCondition | undefined = content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === pin.condition);
    return condition === undefined ? [] : [{ condition, pick: pin.pick }];
  });
}

export function shapedHere(world: World): RunSetup | null {
  const active: RunSetup | null = world.run.active;
  return active !== null && active.zone === world.zone.id ? active : null;
}

function fillOf(content: Content, zone: ZoneDef | undefined, entry: PinnedCondition | undefined): readonly string[] {
  if (entry === undefined || zone === undefined) return [];
  return pickChoices(content, entry.condition.pick, zone).find((choice: PickChoice): boolean => choice.id === entry.pick)?.monsters ?? [];
}

export function shapingOf(content: Content, setup: RunSetup): RunShaping {
  const list: PinnedCondition[] = pinned(content, setup.pins);
  const law: DepthLaw | null = lawAt(content, setup.depth);
  const shapes: readonly RunShape[] = [...list.map((entry: PinnedCondition): RunShape => entry.condition.shape), ...(law === null ? [] : [law.shape])];
  const sum = (read: (shape: RunShape) => number): number => shapes.reduce((total: number, shape: RunShape): number => total + read(shape), 0);
  const fill: PinnedCondition | undefined = list.find((entry: PinnedCondition): boolean => entry.condition.shape.fill && entry.pick !== null);
  const pressure: DepthPressure = depthPressure(content.runTable.depths, setup.depth);
  return {
    rankChance: pressure.rankChance + sum((shape: RunShape): number => shape.rankChance),
    grow: sum((shape: RunShape): number => shape.grow),
    mods: [...new Set<string>(shapes.flatMap((shape: RunShape): readonly string[] => shape.mods))],
    life: pressure.life + sum((shape: RunShape): number => shape.life),
    damage: pressure.damage + sum((shape: RunShape): number => shape.damage),
    fill: fillOf(content, content.zones.get(setup.zone), fill),
    rise: shapes.reduce((best: RunRise | null, shape: RunShape): RunRise | null => (shape.rise !== null && (best === null || shape.rise.chance > best.chance) ? shape.rise : best), null),
    leaderItems: law?.leaderItems ?? 0,
  };
}

export function runShaping(world: World): RunShaping | null {
  const setup: RunSetup | null = shapedHere(world);
  return setup === null ? null : shapingOf(world.content, setup);
}

export function rewardOf(content: Content, pins: readonly RunPin[]): RunReward {
  return pinned(content, pins).reduce((total: RunReward, entry: PinnedCondition): RunReward => addReward(total, entry.condition.reward), NO_REWARD);
}

export function addReward(one: RunReward, other: RunReward): RunReward {
  return { xp: one.xp + other.xp, gold: one.gold + other.gold, items: one.items + other.items, rarity: Math.min(1, one.rarity + other.rarity) };
}

export function setupReward(content: Content, setup: RunSetup): RunReward {
  const base: RunReward = depthReward(content.runTable.depths, setup.depth);
  return addReward(addReward(base, rewardOf(content, setup.pins)), lawAt(content, setup.depth)?.reward ?? NO_REWARD);
}

export function leanBoostOf(content: Content, pins: readonly RunPin[]): number {
  return pinned(content, pins).reduce((total: number, entry: PinnedCondition): number => total + entry.condition.shape.lean, 1);
}

export function runLeanBoost(world: World): number {
  const setup: RunSetup | null = shapedHere(world);
  return setup === null ? 1 : leanBoostOf(world.content, setup.pins);
}

export function dangerOf(content: Content, pins: readonly RunPin[], depth: number = 1): number {
  const pinDanger: number = pinned(content, pins).reduce((total: number, entry: PinnedCondition): number => total + entry.condition.danger, 0);
  return depthDanger(content.runTable.depths, depth) + pinDanger;
}

export function runReward(world: World): RunReward {
  const setup: RunSetup | null = shapedHere(world);
  return setup === null ? NO_REWARD : addReward(setupReward(world.content, setup), { ...NO_REWARD, gold: bannersPaid(world.content, world.zone, setup).gold });
}

export function endRun(world: World, end: RunEnd, unlockedDepth: number | null = null, marksGained: number = 0, vowOpened: boolean = false, gold: number = 0): void {
  const active: RunSetup | null = world.run.active;
  if (active === null) return;
  const elapsed = runElapsed(world.run);
  delete world.run.elapsed;
  delete world.run.stood;
  world.run.active = null;
  if (end === 'left') {
    world.runTrial = null;
    loseHoard(world, 'left');
  }
  world.events.push({ type: 'run_ended', zone: active.zone, depth: active.depth, end, unlockedDepth, marksGained, ...(end === 'cleared' ? { elapsed } : {}), ...(gold > 0 ? { gold } : {}), ...(vowOpened ? { vowOpened } : {}) });
}

export function settleRunZone(world: World, keepRun: boolean): void {
  const active: RunSetup | null = world.run.active;
  if (active === null || active.zone === world.zone.id || keepRun) return;
  endRun(world, 'left');
}

function conditionNamed(content: Content, id: string): RunCondition | undefined {
  return content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === id);
}

function carries(one: RunCondition, other: RunCondition, a: string, b: string): boolean {
  return one.shape.mods.includes(a) && other.shape.mods.includes(b);
}

function modsApart(content: Content, first: RunCondition, second: RunCondition): boolean {
  return content.packRanks.apart.some(([a, b]: ModPair): boolean => carries(first, second, a, b) || carries(first, second, b, a));
}

export function clashes(content: Content, first: string, second: string): boolean {
  const one: RunCondition | undefined = conditionNamed(content, first);
  const two: RunCondition | undefined = conditionNamed(content, second);
  if (one === undefined || two === undefined) return false;
  return one.excludes.includes(second) || two.excludes.includes(first) || modsApart(content, one, two);
}

export function conditionFrom(content: Content, condition: RunCondition): number {
  return condition.shape.mods.reduce((least: number, mod: string): number => Math.max(least, content.packRanks.pool.find((choice: RankModChoice): boolean => choice.mod === mod)?.from ?? 0), 0);
}

export function tooEarly(content: Content, zone: ZoneDef, id: string, level: number = zone.level): boolean {
  const condition: RunCondition | undefined = conditionNamed(content, id);
  return condition !== undefined && conditionFrom(content, condition) > level;
}

export function clashIn(content: Content, pins: readonly RunPin[], id: string): string | null {
  return pins.find((pin: RunPin): boolean => pin.condition !== id && clashes(content, pin.condition, id))?.condition ?? null;
}
