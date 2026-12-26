import assert from 'node:assert/strict';
import { test } from 'node:test';
import { silentMouth } from './dialogue-portrait.ts';

void test('a line without a recording has several beats and comes to rest even on the last line', (): void => {
  const text: string = 'Come with me';
  const readingMs: number = 2200;
  const pose = (ms: number): number => silentMouth(text, ms, readingMs);
  assert.equal(pose(0), 0);
  assert.ok(pose(100) > 0.5);
  assert.ok(pose(240) < 0.02);
  assert.ok(pose(340) > 0.4);
  assert.equal(pose(1200), 0);
  assert.equal(pose(3000), 0);
  assert.equal(silentMouth('..!?', 95, readingMs), 0);
  assert.equal(silentMouth('', 1, readingMs), 0);
});
