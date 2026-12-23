import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PullPose } from './coin-pull.ts';
import { COIN_PULL, pullPose, pullTime } from './coin-pull.ts';

void test('a coin starts where it lay, leaps up and is gone when it reaches the hero', (): void => {
  const start: PullPose = pullPose(0, 0);
  assert.deepEqual([start.share, start.lift, start.size, start.turn], [0, 0, 1, 0]);
  const middle: PullPose = pullPose(COIN_PULL.flight / 2, 0);
  assert.ok(middle.lift > COIN_PULL.lift * 0.9);
  assert.ok(middle.share < 0.5);
  const end: PullPose = pullPose(COIN_PULL.flight, 0);
  assert.ok(Math.abs(end.share - 1) < 0.001);
  assert.equal(end.size, 0);
});

void test('coins leave one after another and speed up all the way in', (): void => {
  assert.ok(pullPose(0.1, 0).share > pullPose(0.1, 4).share);
  const steps: readonly number[] = [0, 1, 2, 3, 4, 5].map((step: number): number => pullPose((COIN_PULL.flight * step) / 5, 0).share);
  const gains: readonly number[] = steps.slice(1).map((share: number, index: number): number => share - (steps[index] ?? 0));
  assert.ok(gains.every((gain: number, index: number): boolean => index === 0 || gain >= (gains[index - 1] ?? 0)));
});

void test('the biggest pile is in the purse in under half a second', (): void => {
  assert.ok(pullTime(15) < 0.5);
  assert.equal(pullPose(pullTime(15), 14).size, 0);
});
