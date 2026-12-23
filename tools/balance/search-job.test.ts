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
import { readFightMessage, readFoughtMessage } from './search-job.ts';
import type { FightJob, FightMessage, FoughtMessage } from './search-job.ts';

const JOB_TEST = { level: 50, seed: 7 } as const;

function jobOf(content: Content): FightJob {
  const weapon: string = must(DUEL_KIT.weapons[0], 'weapon');
  return { level: JOB_TEST.level, candidate: founder(content, createRng(JOB_TEST.seed), JOB_TEST.level, weapon), seed: JOB_TEST.seed, pack: true, policy: 'kite' };
}

void test('a fight sent to another thread and back is the fight played here, written the same way', (): void => {
  const content: Content = loadContent();
  const message: FightMessage = { index: 3, job: jobOf(content) };
  const arrived: FightMessage = readFightMessage(structuredClone(message));
  assert.deepEqual(arrived, message);
  const fight: Fight = playFight(content, message.job);
  const fought: FoughtMessage = { index: 3, fight: playFight(content, arrived.job) };
  assert.equal(JSON.stringify(readFoughtMessage(structuredClone(fought))), JSON.stringify({ index: 3, fight }));
});

void test('a message with a missing slot, an unknown policy or a broken number is refused', (): void => {
  const job: FightJob = jobOf(loadContent());
  const { weapon: _weapon, ...bare } = job.candidate.gear;
  assert.throws((): FightMessage => readFightMessage({ index: 0, job: { ...job, candidate: { ...job.candidate, gear: bare } } }), /job\.candidate\.gear/);
  assert.throws((): FightMessage => readFightMessage({ index: 0, job: { ...job, policy: 'wander' } }), /job\.policy/);
  assert.throws((): FightMessage => readFightMessage({ index: Number.NaN, job }), /message\.index/);
  assert.throws((): FoughtMessage => readFoughtMessage({ index: 0, fight: { policy: 'kite' } }), /message\.fight/);
});
