import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterAct, chapterLabel } from './chapters.ts';

void test('a closed chapter offers to be read and an open one offers to close', (): void => {
  assert.equal(chapterLabel(false, 'Act I'), 'Read Act I');
  assert.equal(chapterLabel(true, 'Act I'), 'Close Act I');
});

void test('a chapter button with no act name still reads as a chapter', (): void => {
  assert.equal(chapterAct(undefined), 'the chapter');
  assert.equal(chapterAct('   '), 'the chapter');
  assert.equal(chapterAct(' Act III '), 'Act III');
});
