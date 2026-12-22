import assert from 'node:assert/strict';
import type { BossAttempt } from '../tools/simulate-boss.ts';
import { bossAttempts } from '../tools/simulate-boss.ts';
import { POLICIES } from '../tools/simulate-policies.ts';
import type { Job, RivalRun } from '../tools/simulate-run.ts';
import { runJob, runRivals } from '../tools/simulate-run.ts';
import type { RunSummary } from '../tools/simulate-summary.ts';
import { spread, summarize } from '../tools/simulate-summary.ts';

export const BOSS_GUARD = { level: 8, repeats: 2, poorSeeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24], poorBelowAverage: 0.12, poorAtMost: 0.88, minutes: 60, carefulSeeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], carefulLosses: 1, medianSeconds: { min: 20, max: 150 } } as const;

interface BossRun {
  readonly attempts: readonly BossAttempt[];
  readonly summary: RunSummary;
}

function winRate(attempts: readonly BossAttempt[]): number {
  return attempts.length === 0 ? 0 : attempts.filter((attempt: BossAttempt): boolean => attempt.outcome === 'won').length / attempts.length;
}

interface PairedFights {
  readonly poor: readonly BossAttempt[];
  readonly average: readonly BossAttempt[];
}

function bossJob(skill: string, build: string, seed: number): Job {
  return { scenario: { kind: 'boss', levels: [BOSS_GUARD.level], repeats: BOSS_GUARD.repeats, minutes: BOSS_GUARD.minutes }, skill, build, seed, danger: 1, toughness: 1 };
}

function bossFights(skill: string, build: string, seed: number): BossRun {
  const stream = runJob(bossJob(skill, build, seed), POLICIES);
  return { attempts: bossAttempts(stream), summary: summarize(stream) };
}

function pairedFights(build: string, seed: number): PairedFights {
  const run: RivalRun = runRivals(bossJob('poor', build, seed), POLICIES, ['average']);
  return { poor: bossAttempts(run.stream), average: bossAttempts(run.rivals.get('average') ?? []) };
}

type Build = 'mixed' | 'marksman';

export function assertCarefulWins(build: Build): void {
  const careful: readonly BossAttempt[] = BOSS_GUARD.carefulSeeds.flatMap((seed: number): readonly BossAttempt[] => {
    const won: BossRun = bossFights('careful', build, seed);
    assert.ok(won.summary.milestones[POLICIES.endCard] !== undefined, `${build} careful never reached the end card on seed ${seed}`);
    assert.equal(won.attempts.length, BOSS_GUARD.repeats, `${build} seed ${seed}`);
    return won.attempts;
  });
  assert.ok(careful.filter((attempt: BossAttempt): boolean => attempt.outcome !== 'won').length <= BOSS_GUARD.carefulLosses, `${build} careful: ${JSON.stringify(careful)}`);
  const median: number = spread(careful.map((attempt: BossAttempt): number => attempt.seconds)).median;
  assert.ok(median >= BOSS_GUARD.medianSeconds.min && median <= BOSS_GUARD.medianSeconds.max, `${build} careful fights last ${median.toFixed(0)} s at the median`);
}

export function assertPoorPlayLoses(build: Build): void {
  const paired: readonly PairedFights[] = BOSS_GUARD.poorSeeds.map((seed: number): PairedFights => pairedFights(build, seed));
  const poor: readonly BossAttempt[] = paired.flatMap((fights: PairedFights): readonly BossAttempt[] => fights.poor);
  const average: readonly BossAttempt[] = paired.flatMap((fights: PairedFights): readonly BossAttempt[] => fights.average);
  const poorRate: number = winRate(poor);
  const averageRate: number = winRate(average);
  assert.ok(poor.length > 0 && average.length > 0, `${build}: ${poor.length} poor and ${average.length} average attempts`);
  assert.ok(poorRate <= averageRate - BOSS_GUARD.poorBelowAverage, `${build} poor wins ${(poorRate * 100).toFixed(0)}%, average ${(averageRate * 100).toFixed(0)}%`);
  assert.ok(poorRate < BOSS_GUARD.poorAtMost, `${build} poor wins ${(poorRate * 100).toFixed(0)}%: ${JSON.stringify(poor)}`);
}
