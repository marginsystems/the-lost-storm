import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../test/support.ts';
import type { MonsterDef, PackMember, ZoneDef, ZonePack } from '../sim/content/types.ts';
import { createRng } from '../sim/rng.ts';
import type { ActArm, ArmPlan, FoeLine, GearModel } from './act-scaling.ts';
import { ACT_SCALING, foeLines, heroSheet, placeFoes, typicalGear } from './act-scaling.ts';
import { pointsAtLevel } from './guide/data.ts';
import type { GuideBuildSpec } from './guide/builds.ts';
import { GUIDE_SPEC, guideBuildPolicy, guideRoute } from './guide/builds.ts';
import type { BuildPolicy } from './simulate-policies.ts';
import { POLICIES } from './simulate-policies.ts';
import { CONTENT } from './simulate-run.ts';

interface ActBand {
  readonly kill: number;
  readonly budget: number;
}

const ACT_FOUR = {
  gear: { dropsPerLevel: 2, lowestShare: 0.6 } satisfies GearModel,
  seed: 1,
  actTwo: ['still_reach', 'still_reach_2', 'still_reach_3', 'mended_ways', 'mended_ways_2', 'mended_ways_3', 'storm_rim', 'storm_rim_2', 'storm_eye'],
  actThree: ['lampbreak_road', 'sluice_yard', 'holding_vault', 'crossing_works'],
  actFour: ['open_crossing', 'bleeding_street', 'torn_hearth', 'first_margin', 'dam_of_hours'],
  actFourBosses: ['bleeding_street', 'wicks_harbour', 'torn_hearth', 'threads_seam', 'reeves_archive', 'dam_of_hours'],
  finale: 'the_first_book',
  killOverActTwo: { low: 1.1, high: 1.6 },
  budgetOverActTwo: 0.38,
} as const;

function planOf(arm: ActArm): ArmPlan {
  const spec: GuideBuildSpec = must(GUIDE_SPEC.builds.find((build: GuideBuildSpec): boolean => build.id === arm.build), arm.build);
  const policy: BuildPolicy = guideBuildPolicy(CONTENT, POLICIES, GUIDE_SPEC, spec);
  return { arm, weights: policy.weights, focus: policy.focus, route: guideRoute(CONTENT, POLICIES, GUIDE_SPEC, spec, CONTENT.skillTree.length) };
}

const PLANS: readonly ArmPlan[] = ACT_SCALING.arms.map(planOf);
const DPS: Map<number, number> = new Map<number, number>();

function mean(values: readonly number[]): number {
  return values.reduce((sum: number, value: number): number => sum + value, 0) / Math.max(1, values.length);
}

function typicalDps(level: number): number {
  const known: number | undefined = DPS.get(level);
  if (known !== undefined) return known;
  const dps: number = mean(PLANS.map((full: ArmPlan): number => {
    const plan: ArmPlan = { ...full, route: full.route.slice(0, pointsAtLevel(CONTENT, level)) };
    return heroSheet(CONTENT, plan, level, typicalGear(CONTENT, plan, level, createRng(ACT_FOUR.seed), ACT_FOUR.gear)).dps;
  }));
  DPS.set(level, dps);
  return dps;
}

function zone(id: string): ZoneDef {
  return must(CONTENT.zones.get(id), id);
}

function band(ids: readonly string[]): ActBand {
  const zones: ZoneDef[] = ids.map(zone);
  return {
    kill: mean(zones.map((place: ZoneDef): number => placeFoes(CONTENT, place).ordinaryLife / typicalDps(place.level))),
    budget: mean(zones.map((place: ZoneDef): number => foeLines(CONTENT, place).reduce((sum: number, line: FoeLine): number => sum + line.count * line.life, 0) / typicalDps(place.level))),
  };
}

function bossOf(id: string): MonsterDef {
  const found: MonsterDef | undefined = zone(id).packs.flatMap((pack: ZonePack): MonsterDef[] => pack.members.flatMap((member: PackMember): MonsterDef[] => {
    const def: MonsterDef | undefined = CONTENT.monsters.get(member.monster);
    return def !== undefined && def.boss !== null ? [def] : [];
  }))[0];
  return must(found, `${id} boss`);
}

const TWO: ActBand = band(ACT_FOUR.actTwo);
const THREE: ActBand = band(ACT_FOUR.actThree);
const FOUR: ActBand = band(ACT_FOUR.actFour);

void test('an Act IV monster takes longer to kill than an Act II one at its level, but not far longer', (): void => {
  const ratio: number = FOUR.kill / TWO.kill;
  assert.ok(ratio >= ACT_FOUR.killOverActTwo.low, `Act IV ordinary kill ${FOUR.kill.toFixed(2)} s is ${ratio.toFixed(2)} of Act II's ${TWO.kill.toFixed(2)} s`);
  assert.ok(ratio <= ACT_FOUR.killOverActTwo.high, `Act IV ordinary kill ${FOUR.kill.toFixed(2)} s is ${ratio.toFixed(2)} of Act II's ${TWO.kill.toFixed(2)} s`);
});

void test('an Act IV monster takes longer to kill than an Act III one', (): void => {
  assert.ok(FOUR.kill > THREE.kill, `Act IV ordinary kill ${FOUR.kill.toFixed(2)} s against Act III's ${THREE.kill.toFixed(2)} s`);
});

void test('an Act IV map holds enough monster life to take a fair share of an Act II map to clear', (): void => {
  const ratio: number = FOUR.budget / TWO.budget;
  assert.ok(ratio >= ACT_FOUR.budgetOverActTwo, `Act IV maps hold ${FOUR.budget.toFixed(0)} s of killing, ${ratio.toFixed(2)} of Act II's ${TWO.budget.toFixed(0)} s`);
});

void test('no boss of Act IV hits harder than its finale', (): void => {
  const finale: MonsterDef = bossOf(ACT_FOUR.finale);
  for (const id of ACT_FOUR.actFourBosses) {
    const boss: MonsterDef = bossOf(id);
    assert.ok(finale.damageMin >= boss.damageMin && finale.damageMax >= boss.damageMax, `${finale.id} hits ${finale.damageMin} to ${finale.damageMax}, ${boss.id} ${boss.damageMin} to ${boss.damageMax}`);
  }
});
