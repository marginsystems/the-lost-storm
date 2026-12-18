import assert from 'node:assert/strict';
import test from 'node:test';
import { autoAdvanceDelayMs } from './dialogue-box.ts';

const VOICED_PAUSE = {
  minMs: 450,
  maxMs: 600,
} as const;

void test('a voiced line waits about half a second before the next line', (): void => {
  const waits: readonly number[] = [
    autoAdvanceDelayMs('Oh. Is it lit?', 1800),
    autoAdvanceDelayMs('A long spoken line that carries on for a while before it ends.', 9000),
    autoAdvanceDelayMs('Short.', 300),
  ];
  for (const wait of waits) {
    assert.ok(wait >= VOICED_PAUSE.minMs, `${wait} is below ${VOICED_PAUSE.minMs}`);
    assert.ok(wait <= VOICED_PAUSE.maxMs, `${wait} is above ${VOICED_PAUSE.maxMs}`);
  }
});

void test('an unvoiced line keeps its reading time', (): void => {
  const silent: number = autoAdvanceDelayMs('Short.', 0);
  assert.ok(silent >= 2200);
  assert.equal(autoAdvanceDelayMs('Short.', 100), silent - 100);
});
