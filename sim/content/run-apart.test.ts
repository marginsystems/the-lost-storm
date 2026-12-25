import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { ModPair } from './rank-types.ts';
import { apartProblems } from './run-apart.ts';
import type { Content } from './types.ts';

const content: Content = loadContent();

function problemsOf(apart: readonly ModPair[]): string[] {
  const problems: string[] = [];
  apartProblems({ ...content, runTable: { ...content.runTable, apart } }, (ok: boolean, problem: string): void => {
    if (!ok) problems.push(problem);
  });
  return problems;
}

void test('the pairs the Descent keeps apart are powers a pack can roll, and none repeats a pair every pack keeps', (): void => {
  assert.deepEqual(problemsOf(content.runTable.apart ?? []), []);
  assert.ok((content.runTable.apart ?? []).length > 0);
});

void test('a pair that names no power, a power only leaders roll or a pair every pack keeps is a mistake in the table', (): void => {
  assert.equal(problemsOf([['hulking', 'nothing']]).length, 1);
  assert.equal(problemsOf([['hulking', 'kincalling']]).length, 1);
  const [known]: readonly (ModPair | undefined)[] = content.packRanks.apart;
  assert.ok(known !== undefined);
  assert.equal(problemsOf([known]).length, 1);
});
