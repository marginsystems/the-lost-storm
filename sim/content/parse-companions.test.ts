import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { companions } from './parse-companions.ts';
import { runTableProblems } from './parse-run-table.ts';
import type { RunCompanions } from './run-table-types.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();
const SHIPPED: readonly RunCompanions[] = content.runTable.companions ?? [];

function problemsOf(listed: readonly RunCompanions[]): string[] {
  return runTableProblems({ ...content, runTable: { ...content.runTable, companions: listed } });
}

function read(together: number, weight: number): readonly RunCompanions[] {
  return companions([{ ground: 'dam_of_hours', monsters: [{ monster: 'tally_runner', together, weight }] }], 'companions');
}

void test('the shipped companions pass, and a table without any reads as none', (): void => {
  assert.ok(SHIPPED.length > 0);
  assert.deepEqual(problemsOf(SHIPPED), []);
  assert.deepEqual(companions(undefined, 'companions'), []);
});

void test('a companion needs a whole number of bodies and a weight above nothing', (): void => {
  assert.deepEqual(read(2, 5), [{ ground: 'dam_of_hours', monsters: [{ monster: 'tally_runner', together: 2, weight: 5 }] }]);
  assert.throws((): unknown => read(1.5, 5), /whole number/);
  assert.throws((): unknown => read(2, 0));
});

void test('a ground listed twice, a ground the Descent never uses, a monster listed twice and a shield bearer are refused', (): void => {
  const runner = { monster: 'tally_runner', together: 2, weight: 5 };
  assert.deepEqual(problemsOf([{ ground: 'dam_of_hours', monsters: [runner] }, { ground: 'dam_of_hours', monsters: [] }]), ['run table lists the companions of a ground twice']);
  assert.deepEqual(problemsOf([{ ground: 'hideout', monsters: [runner] }]), ['the companions of hideout walk a ground the Descent never uses']);
  assert.deepEqual(problemsOf([{ ground: 'dam_of_hours', monsters: [runner, runner] }]), ['the companions of dam_of_hours list a monster twice']);
  assert.deepEqual(problemsOf([{ ground: 'dam_of_hours', monsters: [{ ...runner, monster: 'timekeeper_rank' }] }]), ['the companions of dam_of_hours name timekeeper_rank, which is not a plain monster without a shield']);
});
