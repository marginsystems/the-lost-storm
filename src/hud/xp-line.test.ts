import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createXpTurn, xpMove } from './xp-line.ts';
import type { XpTurn } from './xp-line.ts';

void test('a new level fills the line to its end before it starts again', (): void => {
  assert.equal(xpMove({ level: 1, fraction: 0.9 }, { level: 2, fraction: 0.1 }), 'turn');
  assert.equal(xpMove({ level: 1, fraction: 0.2 }, { level: 2, fraction: 0.6 }), 'turn');
});

void test('experience within a level grows the line, and nothing new leaves it alone', (): void => {
  assert.equal(xpMove(null, { level: 5, fraction: 0.4 }), 'grow');
  assert.equal(xpMove({ level: 2, fraction: 0.1 }, { level: 2, fraction: 0.3 }), 'grow');
  assert.equal(xpMove({ level: 2, fraction: 0.3 }, { level: 2, fraction: 0.3 }), 'still');
});

void test('a second level during the first turn plays its own turn right after, from where the line stands', (): void => {
  const log: string[] = [];
  const waiting: (() => void)[] = [];
  let shown: number = 0.9;
  const turns: XpTurn = createXpTurn(
    {
      start: (from: number): void => void log.push(`start ${from}`),
      stop: (): void => void log.push('stop'),
      after: (_: number, run: () => void): void => void waiting.push(run),
      nextFrame: (run: () => void): void => run(),
    },
    (): number => shown,
  );
  turns.turn(shown);
  shown = 0.2;
  turns.turn(0.1);
  waiting.shift()?.();
  waiting.shift()?.();
  assert.deepEqual(log, ['start 0.9', 'stop', 'start 0.2', 'stop']);
  assert.equal(waiting.length, 0);
  turns.turn(0.5);
  assert.equal(log.at(-1), 'start 0.5');
});
