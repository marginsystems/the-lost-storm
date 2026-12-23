import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createRng } from '../../sim/rng.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { must } from '../../test/support.ts';
import { founder } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import type { Fight } from './search-fight.ts';
import type { FightJob } from './search-job.ts';
import { openPool } from './search-pool.ts';
import type { FightPool } from './search-pool.ts';

class FakeThread extends EventEmitter {
  readonly asked: FightJob[] = [];
  ended: boolean = false;

  postMessage(job: FightJob): void {
    this.asked.push(job);
  }

  terminate(): void {
    this.ended = true;
    this.emit('exit', 1);
  }

  answer(): void {
    const job: FightJob = must(this.asked.shift(), 'a fight to answer');
    const fight: Fight = { policy: job.policy, monster: 'dummy', seed: job.seed, clear: true, seconds: 1, remainingLife: 1, mana: 0, damage: 1, targetLife: 1, rate: 1, casts: [], score: 1 };
    this.emit('message', fight);
  }
}

const candidate: Candidate = founder(loadContent(), createRng(7), 20, must(DUEL_KIT.weapons[0], 'weapon'));

function jobs(seeds: readonly number[]): readonly FightJob[] {
  return seeds.map((seed: number): FightJob => ({ level: 20, candidate, seed, pack: false, policy: 'kite' }));
}

function opened(): { readonly pool: FightPool; readonly first: FakeThread; readonly second: FakeThread } {
  const threads: FakeThread[] = [];
  const pool: FightPool = openPool(2, (): FakeThread => {
    const thread: FakeThread = new FakeThread();
    threads.push(thread);
    return thread;
  });
  return { pool, first: must(threads[0], 'first thread'), second: must(threads[1], 'second thread') };
}

const seedsOf = (fights: readonly Fight[]): readonly number[] => fights.map((fight: Fight): number => fight.seed);

void test('a free thread takes the next fight, and the fights come back in the order they were asked', async (): Promise<void> => {
  const { pool, first, second } = opened();
  const round: Promise<readonly Fight[]> = pool.fightAll(jobs([11, 12, 13]));
  second.answer();
  second.answer();
  first.answer();
  assert.deepEqual(seedsOf(await round), [11, 12, 13]);
  const next: Promise<readonly Fight[]> = pool.fightAll(jobs([21]));
  first.answer();
  assert.deepEqual(seedsOf(await next), [21]);
  assert.deepEqual(await pool.fightAll([]), []);
  pool.close();
  assert.ok(first.ended && second.ended);
});

void test('two searches share the threads, and each gets its own fights back', async (): Promise<void> => {
  const { pool, first, second } = opened();
  const low: Promise<readonly Fight[]> = pool.fightAll(jobs([11, 12, 13]));
  const high: Promise<readonly Fight[]> = pool.fightAll(jobs([51, 52]));
  first.answer();
  first.answer();
  second.answer();
  second.answer();
  first.answer();
  assert.deepEqual(seedsOf(await low), [11, 12, 13]);
  assert.deepEqual(seedsOf(await high), [51, 52]);
});

void test('a thread that stops in the middle of a round fails the round and every later one instead of leaving it waiting', async (): Promise<void> => {
  const { pool, first, second } = opened();
  const round: Promise<readonly Fight[]> = pool.fightAll(jobs([11, 12, 13]));
  first.emit('exit', 9);
  await assert.rejects(round, /stopped with code 9/);
  assert.ok(second.ended);
  await assert.rejects(pool.fightAll(jobs([21])), /stopped with code 9/);
});

void test('an error in a thread and an answer that cannot be read each fail the round', async (): Promise<void> => {
  const broken = opened();
  const round: Promise<readonly Fight[]> = broken.pool.fightAll(jobs([11]));
  broken.first.emit('error', new Error('Invalid combat result'));
  await assert.rejects(round, /Invalid combat result/);
  const garbled = opened();
  const other: Promise<readonly Fight[]> = garbled.pool.fightAll(jobs([11]));
  garbled.first.emit('message', { policy: 'kite' });
  await assert.rejects(other, /fight\.monster/);
});
