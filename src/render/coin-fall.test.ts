import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CoinPose, CoinSlot } from './coin-fall.ts';
import { coinCount, coinPose, COINS, coinSlots, firstLanding } from './coin-fall.ts';

const FRAME: number = 1 / 60;

void test('more gold shows more coins, within a cap', (): void => {
  assert.equal(coinCount(1) >= COINS.fewest - 1, true);
  assert.ok(coinCount(14) > coinCount(3));
  assert.ok(coinCount(60) > coinCount(14));
  assert.equal(coinCount(1_000_000), COINS.most);
});

void test('the same pile always lies the same way, close together and above the floor', (): void => {
  const slots: readonly CoinSlot[] = coinSlots(41, 12);
  assert.deepEqual(coinSlots(41, 12), slots);
  assert.notDeepEqual(coinSlots(42, 12), slots);
  for (const slot of slots) {
    assert.ok(Math.hypot(slot.x, slot.z) <= COINS.spread * 1.2);
    assert.ok(slot.y >= COINS.thickness / 2);
  }
});

void test('every coin flies on its own, comes down flat and never snaps between frames', (): void => {
  const slots: readonly CoinSlot[] = coinSlots(7, 14);
  assert.ok(new Set(slots.map((slot: CoinSlot): number => slot.flight)).size > 10);
  for (const slot of slots) {
    let before: CoinPose = coinPose(0, slot);
    assert.equal(before.share, 0);
    for (let age: number = FRAME; age < COINS.rest + 0.2; age += FRAME) {
      const now: CoinPose = coinPose(age, slot);
      assert.ok(now.height >= 0);
      assert.ok(now.share >= before.share);
      assert.ok(Math.abs(now.height - before.height) < 0.6);
      assert.ok(Math.abs(now.turn - before.turn) < 1.7);
      before = now;
    }
    assert.deepEqual(before, { share: 1, height: 0, turn: slot.lean, size: 1 });
  }
  assert.ok(firstLanding(slots) >= COINS.flight);
});

void test('gold waits for the blow to be seen, then every coin grows out of the body', (): void => {
  for (const slot of coinSlots(7, 14)) {
    for (let age: number = 0; age <= COINS.lead; age += FRAME) assert.deepEqual([coinPose(age, slot).share, coinPose(age, slot).size], [0, COINS.unseen]);
    assert.equal(coinPose(slot.delay + COINS.grow + FRAME, slot).size, 1);
    assert.ok(slot.delay + slot.flight + COINS.bounceTime + COINS.hopTime < COINS.rest);
  }
});
