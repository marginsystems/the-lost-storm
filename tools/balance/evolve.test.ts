import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { buildPoints, buildProblems } from '../../sim/rl/build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { weaponGroupId } from '../../sim/rl/tree-build.ts';
import { must } from '../../test/support.ts';
import { progressRate } from './search-fight.ts';
import { classify, inTurn, referencePanel, search } from './evolve.ts';
import { median } from './diagnostics.ts';
import type { FightAll } from './evolve.ts';
import type { Fight } from './search-fight.ts';
import type { Candidate } from './search-build.ts';
import type { FightJob } from './search-job.ts';

void test('clear rate scales with speed and early death cannot shorten the damage window', (): void => {
  assert.equal(progressRate(1, true, 1), 2 * progressRate(1, true, 2));
  assert.equal(progressRate(0.5, false, 1), progressRate(0.5, false, 8));
});

void test('all confirmation fights must support a flag', (): void => {
  assert.throws((): string => classify([1.5, 1.4]));
  assert.equal(classify([1.5, 1.31, 2]), 'strong');
  assert.equal(classify([0.6, 0.4, 0.69]), 'weak');
  assert.equal(classify([0.3, 0.4, 0.7]), 'unconfirmed');
  assert.equal(classify([1.5, 1.5, 1.3]), 'unconfirmed');
  assert.throws((): string => classify([1, NaN, 1]));
});

void test('a replayable generation descends from both tails with legal gear, skills and point budgets, in whatever order its fights are played', async (): Promise<void> => {
  const content = loadContent();
  const settings = { level: 20, width: 4, rounds: 2, seed: 51 };
  const played: FightAll = inTurn(content);
  const backwards: FightAll = async (jobs: readonly FightJob[]): Promise<readonly Fight[]> => (await played(jobs.toReversed())).toReversed();
  const result = await search(content, settings);
  assert.deepEqual(await search(content, settings, backwards), result);
  assert.equal(result.history.length, 12);
  const reference = referencePanel(content, settings.level);
  assert.deepEqual(result.controls.map((row): Candidate => row.candidate), reference);
  for (const weapon of DUEL_KIT.weapons) assert.equal(reference.filter((candidate): boolean => candidate.build.weapon === weapon).length, 8);
  assert.equal(result.controls.length, 32);
  assert.ok(result.controls.every((control): boolean => control.fights.length === 18));
  const firstSeed = result.controls.map((control): number => {
    const both = control.fights.filter((trial: Fight): boolean => trial.seed === settings.seed + 1);
    assert.equal(both.length, 2);
    return both.reduce((sum: number, trial: Fight): number => sum + trial.score, 0) / 2;
  });
  assert.equal(result.medians[0], median(firstSeed));
  assert.notDeepEqual(result.medians, result.founderMedians.medians);
  assert.deepEqual(new Set(result.validation.map((row): number => row.id)), new Set(result.history.map((entry): number => entry.id)));
  const parents = result.history.slice(4, 8).map((child): number => must(child.parent, 'parent'));
  assert.equal(new Set(parents).size, 4);
  assert.ok(result.history.some((entry): boolean => entry.parent !== null && entry.parent >= settings.width));
  for (const entry of result.history) {
    let ancestor = entry;
    while (ancestor.parent !== null) {
      assert.ok(ancestor.parent < ancestor.id);
      ancestor = must(result.history[ancestor.parent], 'ancestor');
    }
    assert.equal(entry.founderId, ancestor.id);
    const { build, gear } = entry.candidate;
    assert.deepEqual(buildProblems(content, DUEL_KIT, build, settings.level), []);
    assert.equal(build.route.length, buildPoints(content, settings.level));
    assert.equal(weaponGroupId(content, must(gear.weapon, 'weapon').base), weaponGroupId(content, build.weapon));
    assert.equal(Object.values(gear).filter((item): boolean => item?.rarity === 'stormtouched').length, 3);
    for (const slot of ITEM_SLOTS) assert.equal(content.itemBases.get(must(gear[slot], slot).base)?.slot, slot);
    const first = entry.fights.filter((trial): boolean => trial.seed === settings.seed);
    assert.deepEqual(first.map((trial): string => trial.policy), ['rotation', 'primary', 'kite', 'kiteRotation', 'rotation', 'primary', 'kite', 'kiteRotation']);
    const scores: number[] = [];
    for (let i = 0; i < entry.fights.length; i += 3) {
      const runs = entry.fights.slice(i, i + 3);
      assert.deepEqual(runs.map((trial): number => trial.seed), [51, 60, 61]);
      scores.push(must(runs.map((trial): number => trial.score).toSorted((a: number, b: number): number => a - b)[1], 'median'));
    }
    assert.equal(entry.score, (Math.max(...scores.slice(0, 4)) + Math.max(...scores.slice(4))) / 2);
    const retreat = must(first[2], 'kite').casts;
    assert.ok(retreat.length > 1);
    assert.equal(retreat[1], must(first[1], 'primary').casts[0]);
    assert.notEqual(retreat[0], retreat[1]);
    assert.ok(entry.fights.some((fight): boolean => fight.damage > 0));
  }
  for (const swap of result.swaps) {
    const build = must(result.history[swap.id], 'source').candidate.build;
    assert.ok(build.skills.includes(swap.removed));
    assert.ok(!build.skills.includes(swap.added));
    assert.deepEqual(swap.seeds, [55, 56, 57, 58, 59]);
    assert.equal(swap.deltas.length, 5);
    assert.ok(Number.isFinite(swap.medianDelta));
  }
  for (const row of result.validation) {
    assert.deepEqual([...new Set(row.fights.map((fight): number => fight.seed))], [52, 53, 54]);
    const trained = must(result.history[row.id], 'trained');
    assert.deepEqual(row.fights.map((trial): string => trial.policy), [...trained.plan, ...trained.plan, ...trained.plan]);
    assert.equal(row.rateLabel, classify(row.rateRatios));
    assert.equal(row.parentDelta === null, row.id < settings.width);
  }
});

void test('choosing the reference seed cannot replay the panel as the search founders', async (): Promise<void> => {
  const content = loadContent();
  const settings = { level: 20, width: 4, rounds: 1, seed: 0xba1a4ce };
  const panel = referencePanel(content, settings.level);
  const firstBatch: FightAll = (jobs: readonly FightJob[]): Promise<readonly Fight[]> => {
    const candidates = [...new Set(jobs.map((job: FightJob): Candidate => job.candidate))];
    assert.equal(candidates.length, settings.width);
    assert.notDeepEqual(candidates, panel.slice(0, settings.width));
    return Promise.reject(new Error('checked founders'));
  };
  await assert.rejects(search(content, settings, firstBatch), /checked founders/);
});
