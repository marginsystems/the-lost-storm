import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem, WorldEvent } from '../../sim/world/types.ts';
import type { PullPose } from './coin-pull.ts';
import { COIN_PULL, pullPose, pullStart, pullTime, takenBy } from './coin-pull.ts';

function pile(id: number): GroundItem {
  return { id, content: { kind: 'gold', amount: 5 }, pos: { x: 1, z: 1 }, from: { x: 1, z: 1 }, find: null, age: 1, kept: false };
}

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
  assert.ok(pullPose(0.1, pullStart(0, 0)).share > pullPose(0.1, pullStart(4, 0)).share);
  const steps: readonly number[] = [0, 1, 2, 3, 4, 5].map((step: number): number => pullPose((COIN_PULL.flight * step) / 5, 0).share);
  const gains: readonly number[] = steps.slice(1).map((share: number, index: number): number => share - (steps[index] ?? 0));
  assert.ok(gains.every((gain: number, index: number): boolean => index === 0 || gain >= (gains[index - 1] ?? 0)));
});

void test('the biggest pile is in the purse in under half a second', (): void => {
  const starts: readonly number[] = Array.from({ length: 15 }, (_: unknown, index: number): number => pullStart(index, 0));
  assert.ok(pullTime(starts) < 0.5);
  assert.equal(pullPose(pullTime(starts), starts[14] ?? 0).size, 0);
});

void test('a coin still in the air lands before it turns to the hero', (): void => {
  assert.equal(pullStart(0, 0.3), 0.3);
  assert.equal(pullPose(0.29, pullStart(0, 0.3)).share, 0);
});

void test('coins fly only to the hero who picked them up, never for a companion or a pile that was cleared away', (): void => {
  const happened: readonly WorldEvent[] = [
    { type: 'pickup', hero: 1, ground: pile(40) },
    { type: 'pickup', hero: 2, ground: pile(41) },
    { type: 'drop', ground: pile(42) },
  ];
  assert.deepEqual([...takenBy(1, happened)], [40]);
  assert.deepEqual([...takenBy(2, happened)], [41]);
  assert.deepEqual([...takenBy(1, [])], []);
});
