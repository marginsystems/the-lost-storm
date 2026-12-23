import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { BetterMarks } from './better-marks.ts';
import { createBetterMarks } from './better-marks.ts';

function item(uid: number): ItemInstance {
  return { uid, base: 'mudcaked_boots', rarity: 'common', level: 1, affixes: [], ledger: null };
}

interface Bench {
  readonly marks: BetterMarks;
  readonly weighed: number[];
  state: string;
  found: number;
  frame(): boolean;
}

function bench(): Bench {
  let task: (() => void) | null = null;
  const weighed: number[] = [];
  const made: Bench = {
    weighed,
    state: 'a',
    found: 0,
    frame(): boolean {
      const run: (() => void) | null = task;
      task = null;
      run?.();
      return run !== null;
    },
    marks: createBetterMarks(
      {
        next(next: () => void): number {
          task = next;
          return 1;
        },
        cancel(): void {
          task = null;
        },
      },
      (): string => made.state,
      (entry: ItemInstance): boolean => {
        weighed.push(entry.uid);
        return entry.uid % 2 === 0;
      },
      (): void => {
        made.found += 1;
      },
    ),
  };
  return made;
}

void test('a full bag is weighed one item a frame, so opening it never stalls', (): void => {
  const b: Bench = bench();
  b.marks.ask([item(1), null, item(2), item(4)]);
  assert.deepEqual(b.weighed, []);
  b.frame();
  assert.deepEqual(b.weighed, [1]);
  while (b.frame());
  assert.deepEqual(b.weighed, [1, 2, 4]);
  assert.deepEqual([1, 2, 4].map((uid: number): boolean => b.marks.has(uid)), [false, true, true]);
  assert.equal(b.found, 2);
});

void test('an item is weighed again only when what is worn changed', (): void => {
  const b: Bench = bench();
  b.marks.ask([item(2)]);
  while (b.frame());
  b.marks.ask([item(2), item(3)]);
  while (b.frame());
  assert.deepEqual(b.weighed, [2, 3]);
  b.state = 'b';
  b.marks.ask([item(2), item(3)]);
  assert.equal(b.marks.has(2), false);
  while (b.frame());
  assert.deepEqual(b.weighed, [2, 3, 2, 3]);
});

void test('an unidentified item is weighed as soon as it is identified', (): void => {
  const b: Bench = bench();
  b.marks.ask([{ ...item(2), unidentified: true }]);
  assert.equal(b.frame(), false);
  assert.equal(b.marks.has(2), false);
  b.marks.ask([item(2)]);
  while (b.frame());
  assert.deepEqual(b.weighed, [2]);
  assert.equal(b.marks.has(2), true);
});

void test('closing the bag stops the weighing', (): void => {
  const b: Bench = bench();
  b.marks.ask([item(1), item(2)]);
  b.marks.stop();
  assert.equal(b.frame(), false);
  assert.deepEqual(b.weighed, []);
});
