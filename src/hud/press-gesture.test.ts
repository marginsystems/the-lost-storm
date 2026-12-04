import assert from 'node:assert/strict';
import test from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeClock, FakeTimers } from '../../test/backend-support.ts';
import { IDLE_PRESS, PRESS_GESTURE, createPressTracker, ownsMenu, stepPress } from './press-gesture.ts';
import type { PressInput, PressOutcome, PressState, PressStep, PressTracker } from './press-gesture.ts';

function run(inputs: readonly PressInput[]): { readonly state: PressState; readonly outcomes: readonly PressOutcome[] } {
  let state: PressState = IDLE_PRESS;
  const outcomes: PressOutcome[] = [];
  for (const input of inputs) {
    const step: PressStep = stepPress(state, input);
    state = step.state;
    outcomes.push(step.outcome);
  }
  return { state, outcomes };
}

const DOWN: PressInput = { kind: 'down', pointer: 1, x: 100, y: 100, at: 1000 };

void test('a short press is a tap and lets the click through', (): void => {
  const { state, outcomes } = run([DOWN, { kind: 'time', at: 1200 }, { kind: 'up', pointer: 1, at: 1200 }, { kind: 'click' }]);
  assert.deepEqual(outcomes, ['none', 'none', 'tap', 'tap']);
  assert.equal(state.phase, 'idle');
});

void test('a press kept for the hold time is a hold, once, and swallows the click after it', (): void => {
  const at: number = 1000 + PRESS_GESTURE.holdMs;
  const { state, outcomes } = run([DOWN, { kind: 'time', at }, { kind: 'time', at: at + 100 }, { kind: 'up', pointer: 1, at: at + 300 }, { kind: 'click' }]);
  assert.deepEqual(outcomes, ['none', 'hold', 'none', 'none', 'swallow']);
  assert.equal(state.phase, 'idle');
});

void test('a lift after the hold time counts as a hold even when the timer came late', (): void => {
  const { outcomes } = run([DOWN, { kind: 'up', pointer: 1, at: 1000 + PRESS_GESTURE.holdMs + 40 }, { kind: 'click' }]);
  assert.deepEqual(outcomes, ['none', 'hold', 'swallow']);
});

void test('moving past the slop is a drag and never becomes a hold', (): void => {
  const far: number = 100 + PRESS_GESTURE.slop + 1;
  const { state, outcomes } = run([DOWN, { kind: 'move', pointer: 1, x: 104, y: 100, at: 1100 }, { kind: 'move', pointer: 1, x: far, y: 100, at: 1100 }, { kind: 'time', at: 1000 + PRESS_GESTURE.holdMs }, { kind: 'up', pointer: 1, at: 2000 }]);
  assert.deepEqual(outcomes, ['none', 'none', 'drag', 'none', 'none']);
  assert.equal(state.phase, 'idle');
});

void test('a jitter inside the slop keeps the hold building', (): void => {
  const { outcomes } = run([DOWN, { kind: 'move', pointer: 1, x: 100 + PRESS_GESTURE.slop, y: 100, at: 1100 }, { kind: 'time', at: 1000 + PRESS_GESTURE.holdMs }]);
  assert.deepEqual(outcomes, ['none', 'none', 'hold']);
});

void test('a move that arrives after the hold time settles the hold first, so a late timer cannot lose it', (): void => {
  const at: number = 1000 + PRESS_GESTURE.holdMs + 30;
  const { state, outcomes } = run([DOWN, { kind: 'move', pointer: 1, x: 200, y: 100, at }, { kind: 'time', at }, { kind: 'up', pointer: 1, at: at + 100 }, { kind: 'click' }]);
  assert.deepEqual(outcomes, ['none', 'hold', 'none', 'none', 'swallow']);
  assert.equal(state.phase, 'idle');
});

void test('a cancelled press neither taps nor holds', (): void => {
  const { state, outcomes } = run([DOWN, { kind: 'cancel', pointer: 1 }, { kind: 'time', at: 1000 + PRESS_GESTURE.holdMs }]);
  assert.deepEqual(outcomes, ['none', 'none', 'none']);
  assert.equal(state.phase, 'idle');
});

void test('another pointer does not move, lift or cancel the press', (): void => {
  const { outcomes } = run([DOWN, { kind: 'move', pointer: 2, x: 400, y: 400, at: 1100 }, { kind: 'up', pointer: 2, at: 1100 }, { kind: 'cancel', pointer: 2 }, { kind: 'time', at: 1000 + PRESS_GESTURE.holdMs }]);
  assert.deepEqual(outcomes, ['none', 'none', 'none', 'none', 'hold']);
});

void test('the browser menu belongs to the press from touch down until the next press or click', (): void => {
  assert.equal(ownsMenu(IDLE_PRESS), false);
  const pressing: PressState = stepPress(IDLE_PRESS, DOWN).state;
  assert.equal(ownsMenu(pressing), true);
  const held: PressState = stepPress(pressing, { kind: 'time', at: 1000 + PRESS_GESTURE.holdMs }).state;
  assert.equal(ownsMenu(held), true);
  assert.equal(ownsMenu(stepPress(held, { kind: 'up', pointer: 1, at: 2000 }).state), true);
  assert.equal(ownsMenu(stepPress(pressing, { kind: 'move', pointer: 1, x: 200, y: 100, at: 1100 }).state), false);
});

interface Rig {
  readonly clock: FakeClock;
  readonly fake: FakeTimers;
  readonly tracker: PressTracker;
  readonly log: string[];
}

function rig(holds: boolean): Rig {
  const clock: FakeClock = createFakeClock();
  const fake: FakeTimers = createFakeTimers(clock);
  const log: string[] = [];
  const tracker: PressTracker = createPressTracker({
    timers: fake.timers,
    now: clock.read,
    holds: (): boolean => holds,
    building: (on: boolean): void => {
      log.push(on ? 'build' : 'settle');
    },
    held: (): void => {
      log.push('held');
    },
  });
  return { clock, fake, tracker, log };
}

void test('the tracker builds on touch down and acts once when the hold time passes', async (): Promise<void> => {
  const { fake, tracker, log } = rig(true);
  tracker.down(1, 10, 10);
  assert.deepEqual(log, ['build']);
  await fake.advance(PRESS_GESTURE.holdMs - 1);
  assert.deepEqual(log, ['build']);
  await fake.advance(1);
  assert.deepEqual(log, ['build', 'settle', 'held']);
  assert.equal(tracker.ownsMenu(), true);
  tracker.up(1);
  assert.equal(tracker.click(), true);
  assert.equal(fake.pending(), 0);
});

void test('the native long-press menu landing before the hold time does not undo the hold', async (): Promise<void> => {
  const { fake, tracker, log } = rig(true);
  tracker.down(1, 10, 10);
  await fake.advance(PRESS_GESTURE.holdMs - 80);
  assert.equal(tracker.ownsMenu(), true);
  await fake.advance(80);
  assert.equal(tracker.ownsMenu(), true);
  assert.equal(log.filter((entry: string): boolean => entry === 'held').length, 1);
});

void test('the tracker settles a quick tap without acting and lets its click through', async (): Promise<void> => {
  const { fake, tracker, log } = rig(true);
  tracker.down(1, 10, 10);
  await fake.advance(120);
  tracker.up(1);
  assert.deepEqual(log, ['build', 'settle']);
  assert.equal(fake.pending(), 0);
  assert.equal(tracker.click(), false);
  await fake.advance(PRESS_GESTURE.holdMs);
  assert.deepEqual(log, ['build', 'settle']);
});

void test('the tracker stops building when the finger drags away', async (): Promise<void> => {
  const { fake, tracker, log } = rig(true);
  tracker.down(1, 10, 10);
  tracker.move(1, 40, 10);
  assert.deepEqual(log, ['build', 'settle']);
  await fake.advance(PRESS_GESTURE.holdMs);
  assert.deepEqual(log, ['build', 'settle']);
  assert.equal(tracker.ownsMenu(), false);
});

void test('a press on an item a hold cannot act on shows no progress, never acts and leaves the native menu to the right-click path', async (): Promise<void> => {
  const { fake, tracker, log } = rig(false);
  tracker.down(1, 10, 10);
  await fake.advance(PRESS_GESTURE.holdMs * 2);
  tracker.up(1);
  assert.deepEqual(log, []);
  assert.equal(tracker.ownsMenu(), false);
  assert.equal(tracker.click(), false);
});

void test('a mouse click with no touch press before it is never swallowed', (): void => {
  const { tracker } = rig(true);
  assert.equal(tracker.click(), false);
  assert.equal(tracker.ownsMenu(), false);
});

void test('a mouse press after a touch hold forgets it, so the mouse click and right click work', async (): Promise<void> => {
  const { fake, tracker } = rig(true);
  tracker.down(1, 10, 10);
  await fake.advance(PRESS_GESTURE.holdMs);
  tracker.up(1);
  tracker.forget();
  assert.equal(tracker.ownsMenu(), false);
  assert.equal(tracker.click(), false);
});
