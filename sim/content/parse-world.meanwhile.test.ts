import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { quest } from './parse-world.ts';
import { ContentError } from './read.ts';
import { roadProblems } from './road.ts';
import type { Content, QuestDef } from './types.ts';

const STEP = { id: 'wait', type: 'defeat', monster: 'timekeeper_gatekeeper', text: '', waiting: 'Not yet', when: [{ type: 'level', atLeast: 8 }] };
const read = (step: object): QuestDef => quest({ id: 'gate', name: 'Gate', requires: [], objectives: [step] }, 'quests[0]');

void test('a waiting objective may name the zone to go to meanwhile', (): void => {
  assert.equal(read({ ...STEP, meanwhile: 'hall_of_time' }).objectives[0]?.meanwhile, 'hall_of_time');
  assert.equal(read(STEP).objectives[0]?.meanwhile, undefined);
});

void test('a place to go meanwhile needs a waiting line', (): void => {
  assert.throws((): unknown => read({ ...STEP, waiting: null, meanwhile: 'hall_of_time' }), ContentError);
});

void test('a place to go meanwhile must be a zone of the game', (): void => {
  const content: Content = loadContent();
  const holding = (meanwhile: string): Content => ({ ...content, quests: new Map<string, QuestDef>([['gate', read({ ...STEP, meanwhile })]]) });
  assert.ok(roadProblems(holding('nowhere'), new Set<string>()).includes('quest gate objective wait waits in unknown zone nowhere'));
  assert.ok(!roadProblems(holding('hall_of_time'), new Set<string>()).some((problem: string): boolean => problem.includes('waits in unknown zone')));
});
