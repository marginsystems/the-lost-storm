import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import type { CoinSlot } from './coin-fall.ts';
import { coinPose, coinSlots } from './coin-fall.ts';
import type { CoinHeap, CoinPile } from './coin-heap.ts';
import { createCoinHeap } from './coin-heap.ts';
import { COIN_PULL } from './coin-pull.ts';

const HERO: Vector3 = new Vector3(4, 1, 0);
const COUNT: number = 8;
const FRAME: number = 1 / 60;

function coin(heap: CoinHeap, index: number): Vector3 {
  const matrix: Matrix4 = new Matrix4();
  heap.mesh.getMatrixAt(index, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
}

function lying(): { readonly heap: CoinHeap; readonly pile: CoinPile } {
  const heap: CoinHeap = createCoinHeap();
  const pile: CoinPile = heap.add(coinSlots(3, COUNT));
  pile.place(2, 0, 0, 0, 0, 0);
  heap.update(0, HERO);
  return { heap, pile };
}

void test('gold that is picked up flies to the hero and is gone at the end', (): void => {
  const { heap, pile } = lying();
  const lay: Vector3 = coin(heap, 0);
  pile.pull();
  heap.update(0, HERO);
  assert.ok(coin(heap, 0).distanceTo(lay) < 0.001);
  heap.update(COIN_PULL.flight * 0.9, HERO);
  const near: Vector3 = coin(heap, 0);
  assert.ok(near.distanceTo(new Vector3(HERO.x, HERO.y + COIN_PULL.aim, HERO.z)) < 1.4);
  assert.equal(heap.mesh.count, COUNT);
  heap.update(COIN_PULL.most + COIN_PULL.flight, HERO);
  heap.update(0, HERO);
  assert.equal(heap.mesh.count, 0);
  assert.equal(heap.mesh.visible, false);
});

void test('gold in the air is forgotten when the hero leaves for another place', (): void => {
  const { heap, pile } = lying();
  pile.pull();
  heap.update(0.05, HERO);
  heap.forgetPulled();
  heap.update(0, HERO);
  assert.equal(heap.mesh.count, 0);
});

void test('gold taken in the air keeps falling where it was going, and only then leaps to the hero', (): void => {
  const heap: CoinHeap = createCoinHeap();
  const slots: readonly CoinSlot[] = coinSlots(3, COUNT);
  const pile: CoinPile = heap.add(slots);
  const taken: number = 0.45;
  pile.place(taken, 0, 0, 1, 0, 0);
  heap.update(0, HERO);
  pile.pull();
  const [slot] = slots;
  assert.ok(slot !== undefined);
  const lands: number = slot.delay + slot.flight;
  assert.ok(lands > taken);
  let before: Vector3 = coin(heap, 0);
  for (let age: number = taken + FRAME; age < lands; age += FRAME) {
    heap.update(FRAME, HERO);
    const now: Vector3 = coin(heap, 0);
    assert.ok(Math.abs(now.x - (1 + slot.x) * coinPose(age, slot).share) < 0.001);
    assert.ok(now.distanceTo(before) < 0.5);
    before = now;
  }
  for (let step: number = 0; step < 60; step += 1) heap.update(FRAME, HERO);
  assert.equal(heap.mesh.count, 0);
});
