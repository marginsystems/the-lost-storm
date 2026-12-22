import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPointedItems } from './pointed-items.ts';
import type { PointedItems } from './pointed-items.ts';

interface Watched {
  readonly pointed: PointedItems;
  readonly calls: () => number;
}

function watched(): Watched {
  const pointed: PointedItems = createPointedItems();
  let calls: number = 0;
  pointed.watch((): void => {
    calls += 1;
  });
  return { pointed, calls: (): number => calls };
}

const lit = (pointed: PointedItems, uids: readonly number[]): readonly boolean[] => uids.map((uid: number): boolean => pointed.has(uid));

void test('a new answer takes the place of the last, and the same answer again tells nobody', (): void => {
  const { pointed, calls } = watched();
  pointed.point([1, 2]);
  pointed.point([2, 1]);
  assert.equal(calls(), 1);
  pointed.point([2, 3]);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [false, true, true]);
  pointed.point([]);
  assert.deepEqual(lit(pointed, [1, 2, 3]), [false, false, false]);
  assert.equal(calls(), 3);
});

void test('an item that is put on stops glowing and the others go on', (): void => {
  const { pointed, calls } = watched();
  pointed.worn([1]);
  assert.equal(calls(), 0);
  pointed.point([1, 2]);
  pointed.worn([1, 9]);
  assert.deepEqual(lit(pointed, [1, 2]), [false, true]);
  assert.equal(calls(), 2);
});
