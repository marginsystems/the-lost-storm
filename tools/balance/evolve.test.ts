import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import { buildPoints, buildProblems } from '../../sim/rl/build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { weaponGroupId } from '../../sim/rl/tree-build.ts';
import { must } from '../../test/support.ts';
import { classify, search } from './evolve.ts';

void test('all confirmation fights must support a flag', (): void => {
  assert.equal(classify([1.5, 1.31, 2]), 'strong');
  assert.equal(classify([0.6, 0.4, 0.69]), 'weak');
  assert.equal(classify([0.3, 0.4, 0.7]), 'unconfirmed');
  assert.equal(classify([1.5, 1.5, 1.3]), 'unconfirmed');
  assert.throws((): string => classify([NaN]));
});

void test('a replayable generation descends from both tails with legal gear, skills and point budgets', (): void => {
  const content = loadContent();
  const settings = { level: 20, width: 4, rounds: 1, seed: 51 };
  const result = search(content, settings);
  assert.deepEqual(search(content, settings), result);
  assert.equal(result.history.length, 8);
  const parents = result.history.slice(4).map((child): number => must(child.parent, 'parent'));
  assert.equal(new Set(parents).size, 4);
  for (const entry of result.history) {
    const { build, gear } = entry.candidate;
    assert.deepEqual(buildProblems(content, DUEL_KIT, build, settings.level), []);
    assert.equal(build.route.length, buildPoints(content, settings.level));
    assert.equal(weaponGroupId(content, must(gear.weapon, 'weapon').base), weaponGroupId(content, build.weapon));
    assert.equal(Object.values(gear).filter((item): boolean => item?.rarity === 'stormtouched').length, 3);
    for (const slot of ITEM_SLOTS) assert.equal(content.itemBases.get(must(gear[slot], slot).base)?.slot, slot);
    assert.deepEqual(entry.fights.map((trial): string => trial.policy), ['rotation', 'primary', 'kite', 'rotation', 'primary', 'kite']);
    const scores = entry.fights.map((trial): number => trial.score);
    assert.equal(entry.score, (Math.max(...scores.slice(0, 3)) + Math.max(...scores.slice(3))) / 2);
    const retreat = must(entry.fights[2], 'kite').casts;
    assert.ok(retreat.length > 1);
    assert.equal(retreat[1], must(entry.fights[1], 'primary').casts[0]);
    assert.notEqual(retreat[0], retreat[1]);
    assert.ok(entry.fights.some((fight): boolean => fight.damage > 0));
  }
  for (const swap of result.swaps) {
    const build = must(result.history[swap.id], 'source').candidate.build;
    assert.ok(build.skills.includes(swap.removed));
    assert.ok(!build.skills.includes(swap.added));
    assert.equal(swap.deltas.length, 3);
    assert.ok(Number.isFinite(swap.medianDelta));
  }
  for (const row of result.validation) {
    assert.deepEqual([...new Set(row.fights.map((fight): number => fight.seed))], [52, 53, 54]);
    assert.equal(row.parentDelta === null, row.id < settings.width);
  }
});
