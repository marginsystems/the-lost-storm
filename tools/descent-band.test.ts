import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DescentRow, DescentRun } from './descent-band.ts';
import { descentRow, descentTable, runDescent } from './descent-band.ts';
import { POLICIES } from './simulate-policies.ts';
import { CONTENT } from './simulate-run.ts';

function run(outcome: DescentRun['outcome'], seconds: number, skills: readonly string[]): DescentRun {
  return { job: { build: 'b', depth: 5, zone: 'z', seed: 1, red: false, gear: 'fresh' }, outcome, seconds, wardenSeconds: 10, deaths: 1, wardenDeaths: 0, gold: 600, items: 6, good: 1, warden: 'w', wardenMods: [], wardenSkills: skills };
}

void test('a row counts clears, clears in time, and rewards for each minute spent, lost runs included', (): void => {
  const row: DescentRow = descentRow(5, [run('cleared', 120, ['a']), run('cleared', 500, ['b']), run('deaths', 100, [])], 480);
  assert.deepEqual([row.runs, row.cleared, row.inTime, row.seconds, row.deaths, row.fights], [3, 2, 1, 310, 1, 2]);
  assert.equal(Math.round(row.goldPerMinute), 150);
  assert.match(descentTable([row]), /\| 5 \| 3 \| 2 \| 1 \| 310 \|/);
});

void test('a level 80 hero in rare gear walks a first Depth to its Warden and beats it', (): void => {
  const done: DescentRun = runDescent(CONTENT, POLICIES, { build: 'windrunner', depth: 1, zone: 'dam_of_hours', seed: 1, red: false, gear: 'fresh' });
  assert.equal(done.outcome, 'cleared');
  assert.ok(done.items > 0 && done.gold > 0);
  assert.notEqual(done.warden, '-');
});
