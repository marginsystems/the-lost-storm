import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Timers } from '../backend/backend.ts';
import { LOAD_AGAIN, loadAgain } from './load-again.ts';

interface Broken {
  readonly load: () => Promise<void>;
  readonly timers: Timers;
  readonly asked: () => number;
  readonly waited: readonly number[];
}

function broken(): Broken {
  const waited: number[] = [];
  let asked: number = 0;
  return {
    waited,
    asked: (): number => asked,
    load: (): Promise<void> => {
      asked += 1;
      return Promise.reject(new Error('offline'));
    },
    timers: {
      after: (ms: number, task: () => void): (() => void) => {
        waited.push(ms);
        task();
        return (): void => undefined;
      },
    },
  };
}

void test('a load that keeps failing is asked for again after each wait, longer every time, and then says why', async (): Promise<void> => {
  const { load, timers, asked, waited } = broken();
  await assert.rejects(loadAgain(load, (): boolean => true, timers), /offline/);
  assert.equal(asked(), LOAD_AGAIN.waitsMs.length + 1);
  assert.deepEqual(waited, LOAD_AGAIN.waitsMs);
  assert.deepEqual([...waited].toSorted((one: number, other: number): number => one - other), waited);
});

void test('nobody waits for a look the player has already moved on from', async (): Promise<void> => {
  const { load, timers, asked, waited } = broken();
  await assert.rejects(loadAgain(load, (): boolean => false, timers), /offline/);
  assert.equal(asked(), 1);
  assert.deepEqual(waited, []);
});

void test('a load that works is asked for once', async (): Promise<void> => {
  let asked: number = 0;
  await loadAgain((): Promise<void> => {
    asked += 1;
    return Promise.resolve();
  }, (): boolean => true, broken().timers);
  assert.equal(asked, 1);
});
