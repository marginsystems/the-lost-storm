import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AFFECTED, dependents, readRepository } from './affected.ts';
import { BALANCE_SEARCH, balanceReach, loadedBy } from './ci-plan.ts';

const { graph } = readRepository('.', AFFECTED);

const LOADED: ReadonlySet<string> = loadedBy(graph, [BALANCE_SEARCH]);

void test('every file Balance Lab does not start for is one its search never loads', (): void => {
  const quiet: readonly string[] = [...graph.files].filter((path: string): boolean => path.startsWith('data/') && balanceReach([path], LOADED) === 'none');
  assert.ok(quiet.includes('data/audio.json'));
  assert.deepEqual(quiet.filter((path: string): boolean => dependents(graph, path).has(BALANCE_SEARCH)), []);
});

void test('what the search loads is what reaches it when followed the other way', (): void => {
  for (const path of ['data/skills.json', 'data/audio.json', 'sim/world/skills.ts', 'sim/wear.ts', 'src/hud/hud.ts']) assert.equal(LOADED.has(path), dependents(graph, path).has(BALANCE_SEARCH), path);
  assert.ok(LOADED.has('data/skills.json'));
});

void test('a change to how a fight works starts the search, a change to data asks the fingerprint first', (): void => {
  assert.equal(balanceReach(['sim/world/skills.ts'], LOADED), 'code');
  assert.equal(balanceReach(['data/skills.json'], LOADED), 'data');
  assert.equal(balanceReach(['data/skills.json', 'sim/world/skills.ts'], LOADED), 'code');
  assert.equal(balanceReach(['src/hud/hud.ts', 'sim/world/skills.test.ts'], LOADED), 'none');
});
