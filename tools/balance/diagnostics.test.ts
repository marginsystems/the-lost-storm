import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnose, reportRows } from './diagnostics.ts';
import { combatScore } from './search-fight.ts';
import type { Fight } from './search-fight.ts';

function samples(rate: number, remainingLife: number): Fight[] {
  return [1, 2, 3].map((seed: number): Fight => ({
    policy: 'primary', seed, rate, remainingLife, monster: 'target', seconds: 8,
    incoming: 0, enemyCasts: 0, flaskUses: 0, mana: 0, damage: rate * 8, targetLife: 1, casts: [], clear: false, score: combatScore(rate, 8, remainingLife),
  }));
}

void test('fast clears retain meaningful score differences and idling cannot earn survival points', (): void => {
  assert.ok(combatScore(2, 8, 1) - combatScore(1, 8, 1) > combatScore(1, 8, 1) - combatScore(0.5, 8, 1));
  assert.equal(combatScore(0, 20, 1), 0);
  assert.ok(combatScore(0.05, 8, 1) > combatScore(0.05, 8, 0));
});

void test('a fast but fragile build triggers independent flags without dividing by zero life', (): void => {
  const controls = [samples(0.04, 1), samples(0.06, 0.8)];
  const result = diagnose('single', samples(0.1, 0), controls);
  assert.equal(result.pace, 'strong');
  assert.equal(result.survival, 'weak');
  assert.equal(result.deaths, 3);
  assert.deepEqual(result.rateRatios, [2, 2, 2]);
  const stalled = diagnose('boss', samples(0.01, 1), [samples(0, 0)]);
  assert.equal(stalled.pace, 'unavailable');
  assert.equal(stalled.survival, 'strong');
  assert.throws(() => diagnose('pack', samples(0.1, 1), [samples(0.06, 1).toReversed()]), /Unpaired/);
});

void test('a flooded report keeps both score extremes, lists alerts first and never repeats overlapping rows', (): void => {
  const rows = Array.from({ length: 216 }, (_: unknown, id: number): { id: number; confirmed: string[] } => ({
    id, confirmed: id >= 40 && id < 180 ? ['rate weak'] : [],
  }));
  const shown = reportRows(rows);
  assert.equal(shown.length, 100);
  const ids = new Set(shown.map((row): number => row.id));
  assert.equal(ids.size, 100);
  for (const row of [...rows.slice(0, 40), ...rows.slice(-40)]) assert.ok(ids.has(row.id));
  assert.ok(shown.slice(0, 24).every((row): boolean => row.confirmed.length > 0));
  assert.equal(reportRows(rows.slice(0, 60)).length, 60);
});
