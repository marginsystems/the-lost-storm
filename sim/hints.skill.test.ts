import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content/content.ts';
import type { HintsDef } from './content/hints.ts';
import { loadHints } from './content/hints.ts';
import type { HintState } from './hints.ts';
import { createHintState, stillTeachesSkill } from './hints.ts';

const defs: HintsDef = loadHints(loadContent());

void test('a skill is taught by its own hint or by the hint of the slot it lands in, until that hint was seen', (): void => {
  const state: HintState = createHintState([]);
  assert.equal(stillTeachesSkill(defs, state, 'dodge_roll', 5, true), true);
  assert.equal(stillTeachesSkill(defs, state, 'thunderclap', 1, true), true);
  assert.equal(stillTeachesSkill(defs, state, 'thunderclap', 4, true), false);
  assert.equal(stillTeachesSkill(defs, state, 'thunderclap', null, true), false);
  assert.equal(stillTeachesSkill(defs, createHintState(['roll', 'skills']), 'dodge_roll', 5, true), false);
});

void test('a skill that finds no free slot is taught by no hint, so the banner can say that the bar is full', (): void => {
  assert.equal(stillTeachesSkill(defs, createHintState([]), 'dodge_roll', null, true), false);
});

void test('with hints off nothing is taught, so the banner tells of the skill instead', (): void => {
  assert.equal(stillTeachesSkill(defs, createHintState([]), 'dodge_roll', 5, false), false);
});
