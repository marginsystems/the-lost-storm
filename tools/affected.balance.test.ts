import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AFFECTED, dependents, matchesAny, readRepository } from './affected.ts';

const SEARCH: string = 'tools/balance/search.ts';

const SKIPPED: RegExp = /^\s+- '!([^']+)'$/gm;

void test('every file Balance Lab does not start for is one its search never loads', (): void => {
  const workflow: string = readFileSync('.github/workflows/balance.yml', 'utf8');
  const skipped: readonly string[] = [...workflow.matchAll(SKIPPED)].map((match: RegExpExecArray): string => match[1] ?? '');
  const { graph } = readRepository('.', AFFECTED);
  assert.ok(skipped.length > 0);
  assert.ok(dependents(graph, 'data/skills.json').has(SEARCH));
  const files: readonly string[] = [...graph.files].filter((path: string): boolean => matchesAny(path, skipped));
  assert.ok(files.length > 0);
  assert.deepEqual(files.filter((path: string): boolean => dependents(graph, path).has(SEARCH)), []);
});
