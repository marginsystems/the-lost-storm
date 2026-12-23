import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coilBias, impactScale } from './motion-blend.ts';

const WINDUP: number = 1.35;

function playedBy(share: number, bias: number | undefined, frame: number): number {
  let left: number = WINDUP;
  let played: number = 0;
  while (WINDUP - left < share * WINDUP - 1e-9) {
    const step: number = Math.min(frame, left, share * WINDUP - (WINDUP - left));
    played += (step / WINDUP) * impactScale(left, WINDUP, step, bias);
    left -= step;
  }
  return played;
}

void test('a coiled attack holds back, then covers a third of its motion in the last sixth of the wind-up', (): void => {
  const bias: number = coilBias(WINDUP);
  assert.ok(playedBy(0.5, bias, 1 / 60) < 0.32);
  assert.ok(1 - playedBy(5 / 6, bias, 1 / 60) > 0.33);
  assert.ok(1 - playedBy(5 / 6, undefined, 1 / 60) < 0.22);
});

void test('a coiled attack still lands on the frame the rules hit, at any frame rate, and never runs backwards', (): void => {
  for (const windup of [0.1, 0.4, 0.8, 3]) {
    const bias: number = coilBias(windup);
    for (const frame of [1 / 144, 1 / 60, 1 / 24]) assert.ok(Math.abs(playedBy(1, bias, frame) - 1) < 1e-6);
    let last: number = 0;
    for (let share: number = 0.05; share <= 1; share += 0.05) {
      const played: number = playedBy(share, bias, 1 / 60);
      assert.ok(played >= last);
      last = played;
    }
  }
});

void test('a quick jab coils less than a heavy blow', (): void => {
  assert.ok(coilBias(0.2) < coilBias(0.6));
  assert.equal(coilBias(2), coilBias(1));
});
