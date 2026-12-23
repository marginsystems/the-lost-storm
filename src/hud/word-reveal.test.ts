import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WORD_REVEAL, wordsOf, wordStepMs } from './word-reveal.ts';

void test('a line is split into its words and nothing is lost', (): void => {
  assert.deepEqual(wordsOf('Oh. Is it  lit?'), ['Oh.', 'Is', 'it', 'lit?']);
  assert.deepEqual(wordsOf('灯火をつけて'), ['灯火をつけて']);
  assert.deepEqual(wordsOf(''), []);
});

void test('a short line keeps the reading beat and a long one is never slower to appear than the span', (): void => {
  assert.equal(wordStepMs(1), 0);
  assert.equal(wordStepMs(6), WORD_REVEAL.stepMs);
  for (const words of [2, 10, 40, 120]) assert.ok(wordStepMs(words) * (words - 1) <= WORD_REVEAL.spanMs + 1e-9);
});
