import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createRng } from '../../sim/rng.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { must } from '../../test/support.ts';
import { playFight } from './evolve.ts';
import { founder } from './search-build.ts';
import type { Fight } from './search-fight.ts';
import { readFight, readFightJob } from './search-job.ts';
import type { FightJob } from './search-job.ts';

const JOB_TEST = { level: 50, seed: 7 } as const;

function jobOf(content: Content): FightJob {
  const weapon: string = must(DUEL_KIT.weapons[0], 'weapon');
  return { level: JOB_TEST.level, candidate: founder(content, createRng(JOB_TEST.seed), JOB_TEST.level, weapon), seed: JOB_TEST.seed, pack: true, policy: 'kite' };
}

void test('a fight sent to another thread and back is the fight played here, written the same way', (): void => {
  const content: Content = loadContent();
  const job: FightJob = jobOf(content);
  const arrived: FightJob = readFightJob(structuredClone(job));
  assert.deepEqual(arrived, job);
  assert.equal(JSON.stringify(readFight(structuredClone(playFight(content, arrived)))), JSON.stringify(playFight(content, job)));
});

void test('a fight with a missing slot, an unknown policy or a broken number is refused', (): void => {
  const job: FightJob = jobOf(loadContent());
  const { weapon: _weapon, ...bare } = job.candidate.gear;
  assert.throws((): FightJob => readFightJob({ ...job, candidate: { ...job.candidate, gear: bare } }), /job\.candidate\.gear/);
  assert.throws((): FightJob => readFightJob({ ...job, policy: 'wander' }), /job\.policy/);
  assert.throws((): FightJob => readFightJob({ ...job, seed: Number.NaN }), /job\.seed/);
  assert.throws((): Fight => readFight({ policy: 'kite' }), /fight\.monster/);
});
