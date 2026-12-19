import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSaveKeeper, SAVE_KEEPER } from './save-keeper.ts';
import type { SaveKeeper } from './save-keeper.ts';

interface Bench {
  readonly keeper: SaveKeeper;
  readonly saves: boolean[];
  flushes: number;
  accepts: boolean;
  elsewhere: boolean;
}

const LONG: number = SAVE_KEEPER.everySeconds + 0.1;

function bench(): Bench {
  const saves: boolean[] = [];
  const state: Bench = {
    saves,
    flushes: 0,
    accepts: true,
    elsewhere: false,
    keeper: createSaveKeeper({
      save: (urgent: boolean): boolean => {
        saves.push(urgent);
        return state.accepts;
      },
      flush: (): void => {
        state.flushes += 1;
      },
      elsewhere: (): boolean => state.elsewhere,
    }),
  };
  return state;
}

void test('nothing is saved while nothing changed', (): void => {
  const { keeper, saves } = bench();
  keeper.frame(LONG);
  keeper.persist();
  assert.deepEqual(saves, []);
});

void test('an ordinary change waits for the interval and is saved once', (): void => {
  const { keeper, saves } = bench();
  keeper.changed();
  keeper.frame(0.1);
  assert.deepEqual(saves, []);
  keeper.frame(LONG);
  keeper.frame(LONG);
  assert.deepEqual(saves, [false]);
});

void test('an urgent change is saved on the next frame, marked urgent', (): void => {
  const { keeper, saves } = bench();
  keeper.hurry();
  keeper.frame(0.01);
  keeper.frame(LONG);
  assert.deepEqual(saves, [true]);
});

void test('a held save waits and goes out once it is let go', (): void => {
  const { keeper, saves } = bench();
  keeper.hold(true);
  keeper.hurry();
  keeper.frame(LONG);
  assert.equal(keeper.held, true);
  assert.deepEqual(saves, []);
  keeper.hold(false);
  keeper.frame(0.01);
  assert.deepEqual(saves, [true]);
});

void test('a world that another machine owns is never saved here', (): void => {
  const state: Bench = bench();
  state.elsewhere = true;
  state.keeper.changed();
  state.keeper.hurry();
  state.keeper.frame(LONG);
  state.keeper.saveNow();
  assert.deepEqual(state.saves, []);
  assert.equal(state.flushes, 1);
});

void test('a save the backend refuses stays pending for the next interval', (): void => {
  const state: Bench = bench();
  state.accepts = false;
  state.keeper.changed();
  state.keeper.frame(LONG);
  state.accepts = true;
  state.keeper.frame(0.1);
  assert.equal(state.saves.length, 1);
  state.keeper.frame(LONG);
  assert.deepEqual(state.saves, [false, false]);
});

void test('saving now sends the change at once and flushes the backend', (): void => {
  const state: Bench = bench();
  state.keeper.changed();
  state.keeper.saveNow();
  assert.deepEqual(state.saves, [false]);
  assert.equal(state.flushes, 1);
});

void test('a forgotten change is not written back, urgent or not', (): void => {
  const { keeper, saves } = bench();
  keeper.changed();
  keeper.hurry();
  keeper.forget();
  keeper.frame(LONG);
  keeper.persist();
  assert.deepEqual(saves, []);
});
