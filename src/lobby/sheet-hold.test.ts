import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FakeClock, FakeTimers } from '../../test/backend-support.ts';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { holdAtTop, SHEET_HOLD } from './sheet-hold.ts';

void test('the panel stays at the top of the column while the form above it folds shut, and is let go after that', async (): Promise<void> => {
  const clock: FakeClock = createFakeClock();
  const waits: FakeTimers = createFakeTimers(clock);
  const column: { scrollTop: number } = { scrollTop: 0 };
  const panel: { offsetTop: number } = { offsetTop: 210 };
  const watching: Set<() => void> = new Set<() => void>();
  holdAtTop(column, panel, {
    above: (next: () => void): (() => void) => {
      watching.add(next);
      return (): void => void watching.delete(next);
    },
    timers: waits.timers,
  });
  assert.equal(column.scrollTop, 210);
  for (const top of [190, 160, 135]) {
    panel.offsetTop = top;
    for (const changed of watching) changed();
    assert.equal(column.scrollTop, top);
  }
  assert.equal(watching.size, 1);
  await waits.advance(SHEET_HOLD.ms);
  assert.equal(watching.size, 0);
});
