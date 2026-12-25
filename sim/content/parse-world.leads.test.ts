import assert from 'node:assert/strict';
import { test } from 'node:test';
import { quest } from './parse-world.ts';
import { ContentError } from './read.ts';
import type { QuestDef } from './types.ts';

const STEP = { id: 'arrive', type: 'reach', zone: 'hideout', x: 1, z: 1, radius: 2, text: '' };
const read = (step: object): QuestDef => quest({ id: 'way', name: 'Way', requires: [], objectives: [step] }, 'quests[0]');

void test('a place to reach may ask to be led to', (): void => {
  assert.equal(read({ ...STEP, leads: true }).objectives[0]?.leads, true);
  assert.equal(read(STEP).objectives[0]?.leads, undefined);
});

void test('only a place to reach can be led to, and only with a yes or no', (): void => {
  assert.throws((): unknown => read({ id: 'win', type: 'moment', text: '', leads: true }), ContentError);
  assert.throws((): unknown => read({ ...STEP, leads: 'yes' }), ContentError);
});
