import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPointedItems } from './pointed-items.ts';
import type { PointedItems } from './pointed-items.ts';

const lit = (pointed: PointedItems, uids: readonly number[]): readonly number[] => uids.filter((uid: number): boolean => pointed.has(uid));

function advised(): PointedItems {
  const pointed: PointedItems = createPointedItems();
  pointed.point([1, 2]);
  return pointed;
}

void test('the item clicked on is the only one lit once its place is open, and the rest come back when it closes', (): void => {
  const pointed: PointedItems = advised();
  pointed.find(3, false);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [1, 2, 3]);
  pointed.reach(3);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [3]);
  pointed.leave(1);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [3]);
  pointed.leave(3);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [1, 2]);
});

void test('an item found while its place is still shut stays lit until that place has been opened', (): void => {
  const pointed: PointedItems = advised();
  pointed.find(3, false);
  pointed.leave(3);
  assert.equal(pointed.has(3), true);
});

void test('a found item stops glowing when it is put on, and a worn one when it is taken off', (): void => {
  const pointed: PointedItems = createPointedItems();
  pointed.find(3, false);
  pointed.reach(3);
  pointed.worn([5]);
  assert.equal(pointed.has(3), true);
  pointed.worn([3, 5]);
  assert.equal(pointed.has(3), false);
  pointed.find(5, true);
  pointed.worn([3, 5]);
  assert.equal(pointed.has(5), true);
  pointed.worn([3]);
  assert.equal(pointed.has(5), false);
});

void test('a new answer lets go of the item found for the last one', (): void => {
  const pointed: PointedItems = advised();
  pointed.find(3, false);
  pointed.point([4]);
  assert.equal(pointed.found(), null);
  assert.deepEqual(lit(pointed, [1, 2, 3, 4]), [4]);
});
