import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quest } from './parse-world.ts';
import type { ObjectiveDef, QuestDef } from './types.ts';

const COUNTED: Readonly<Record<string, unknown>> = { id: 'fight', type: 'moment', times: 3, text: 'Fight', sets: { road: 'walked' }, gift: { rarity: 'magic', items: 1 } };

function read(objective: unknown, extra: Readonly<Record<string, unknown>> = {}): QuestDef {
  return quest({ id: 'step', name: 'Step', requires: [], objectives: [objective], ...extra }, 'quests[0]');
}

void test('a counted moment becomes one objective for each, and only the last one gives and sets', (): void => {
  const objectives: readonly ObjectiveDef[] = read(COUNTED).objectives;
  assert.deepEqual(objectives.map((objective: ObjectiveDef): string => objective.id), ['fight_1', 'fight_2', 'fight']);
  assert.deepEqual(objectives.map((objective: ObjectiveDef): string => objective.text), ['Fight', 'Fight', 'Fight']);
  assert.deepEqual(objectives.map((objective: ObjectiveDef): boolean => objective.gift !== null), [false, false, true]);
  assert.deepEqual(objectives.map((objective: ObjectiveDef): number => Object.keys(objective.sets).length), [0, 0, 1]);
});

void test('only whole numbers of moments are counted', (): void => {
  assert.throws((): QuestDef => read({ ...COUNTED, times: 2.5 }), /whole number/);
  assert.throws((): QuestDef => read({ ...COUNTED, times: 0 }), /above zero/);
  assert.throws((): QuestDef => read({ id: 'go', type: 'reach', zone: 'hideout', x: 1, z: 1, radius: 1, text: 'Go', times: 2 }), /only moments are counted/);
});

void test('a quest may name the gate its road leads to', (): void => {
  assert.deepEqual(read(COUNTED, { toward: { quest: 'the_gate', from: 2 } }).toward, { quest: 'the_gate', from: 2 });
  assert.equal(read(COUNTED).toward, undefined);
  assert.throws((): QuestDef => read(COUNTED, { toward: { quest: 'the_gate', from: 1.5 } }), /whole number/);
});
