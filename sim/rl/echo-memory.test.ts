import assert from 'node:assert/strict';
import { test } from 'node:test';
import { played } from '../../test/save-support.ts';
import { must } from '../../test/support.ts';
import { parseSaveText, toSave } from '../save.ts';
import { tactics } from './echo-experience.ts';
import { learnTactics, readEchoMemory, tacticPreference } from './echo-memory.ts';

void test('the gear panel compares the equipped weapon against a bounded saved checkpoint', (): void => {
  const action = tactics(2, 2, 8, 10, 1, true);
  let memory = learnTactics(undefined, 'crossbow', action, 1);
  assert.equal(memory.checkpoint?.lessons, 0);
  assert.ok(tacticPreference(memory, 'crossbow', 'focus') > tacticPreference(memory, 'blade', 'focus'));
  assert.equal(tacticPreference(must(memory.checkpoint, 'baseline'), 'crossbow', 'focus'), 0);
  for (let i = 1; i < 10; i += 1) memory = learnTactics(memory, 'crossbow', action, 1);
  assert.equal(memory.checkpoint?.lessons, 0);
  const previous = memory;
  memory = learnTactics(previous, 'blade', action, -1);
  const checkpoint = must(memory.checkpoint, 'latest baseline');
  assert.equal(checkpoint.lessons, 10);
  assert.equal(tacticPreference(checkpoint, 'blade', 'focus'), tacticPreference(previous, 'blade', 'focus'));
  assert.ok(tacticPreference(memory, 'blade', 'focus') < tacticPreference(checkpoint, 'blade', 'focus'));
  assert.deepEqual(readEchoMemory(memory), memory);
  assert.equal(readEchoMemory({ ...memory, checkpoint: memory })?.checkpoint, undefined);
});

void test('old saves keep current tactics without inventing history', (): void => {
  const world = played();
  const raw = toSave(world);
  const action = tactics(1, 1, 1, 2, 0, true);
  const { version, shared, weapons } = learnTactics(undefined, 'axe', action, 1);
  const memory = { version, shared, weapons, lessons: 47 };
  const ash = must(raw.company[0], 'Ash');
  const save = must(parseSaveText(world.content, JSON.stringify({ ...raw, company: [{ ...ash, memory }] })), 'old save');
  assert.deepEqual(save.company[0]?.memory, memory);
  const next = learnTactics(save.company[0].memory, 'axe', action, 1);
  assert.equal(next.checkpoint?.lessons, 47);
  assert.deepEqual(next.checkpoint.shared, shared);
});
