import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DescentRowRun, RowFloor, RowStand } from './descent-row.ts';
import { rowStand, rowTable, runRow } from './descent-row.ts';
import { POLICIES } from './simulate-policies.ts';
import { CONTENT } from './simulate-run.ts';

function floor(kept: boolean, hoardItems: number): RowFloor {
  return { depth: 60, zone: 'z', outcome: kept ? 'cleared' : 'deaths', kept, seconds: 60, deaths: kept ? 0 : 3, gold: 100, items: 10, hoardGold: hoardItems * 10, hoardItems };
}

function row(floors: readonly RowFloor[]): DescentRowRun {
  return { job: { build: 'b', depth: 60, zone: 'z', seed: 1, red: false, gear: 'farmed' }, floors };
}

void test('going home after so many Wardens counts the hoard only for the rows that got there, and the minutes of all of them', (): void => {
  const runs: readonly DescentRowRun[] = [row([floor(true, 0), floor(true, 3), floor(false, 0)]), row([floor(true, 0), floor(false, 0)]), row([floor(false, 0)])];
  const one: RowStand = rowStand(60, 1, runs);
  assert.deepEqual([one.reached, one.minutes, one.items, one.gold], [2, 3, 10, 100]);
  const two: RowStand = rowStand(60, 2, runs);
  assert.deepEqual([two.reached, two.minutes, two.items, two.hoardItems, two.hoardGold], [1, 5, 53 / 5, 3, 30]);
  assert.match(rowTable([two]), /\| 60 \| 2 \| 3 \| 1 \| 3\.0 \| 30 \| 10\.6 \| 106 \|/);
});

void test('a hero in the best gear beats a first Warden, takes the stair and meets a second floor on another ground', (): void => {
  const { floors } = runRow(CONTENT, POLICIES, { build: 'windrunner', depth: 1, zone: 'storm_rim', seed: 2, red: false, gear: 'farmed' }, 2);
  assert.equal(floors.length, 2);
  assert.notEqual(floors[1]?.zone, floors[0]?.zone);
  assert.ok((floors[1]?.depth ?? 0) > 1);
  assert.equal(floors[0]?.hoardItems, 0);
  if (floors[1]?.kept === true) assert.ok(floors[1].hoardItems > 0);
});
