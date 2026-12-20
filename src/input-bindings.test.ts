import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BindingTracker } from './input-bindings.ts';
import { buttonDown, createBindingTracker, MOUSE_BUTTONS } from './input-bindings.ts';

const LEFT: string = 'mouse_left';

void test('a pressed binding is fresh once and held until lifted', (): void => {
  const tracker: BindingTracker = createBindingTracker();
  tracker.press('KeyQ');
  tracker.press('KeyQ');
  assert.equal(tracker.isHeld('KeyQ'), true);
  assert.deepEqual([...tracker.take().fresh], ['KeyQ']);
  assert.equal(tracker.take().fresh.size, 0);
  tracker.lift('KeyQ');
  tracker.lift('KeyQ');
  assert.equal(tracker.isHeld('KeyQ'), false);
  assert.deepEqual([...tracker.take().up], ['KeyQ']);
});

void test('the pointer report presses and lifts each mouse button by its bit', (): void => {
  const tracker: BindingTracker = createBindingTracker();
  tracker.follow({ button: 0, buttons: 1 });
  assert.equal(tracker.isHeld(LEFT), true);
  assert.equal(tracker.isHeld('mouse_right'), false);
  tracker.take();
  tracker.follow({ button: 2, buttons: 3 });
  assert.equal(tracker.isHeld('mouse_right'), true);
  tracker.take();
  tracker.follow({ button: 0, buttons: 2 });
  assert.equal(tracker.isHeld(LEFT), false);
  assert.deepEqual([...tracker.take().up], [LEFT]);
  const right = MOUSE_BUTTONS.find((entry): boolean => entry.binding === 'mouse_right');
  assert.equal(right !== undefined && buttonDown(2, right), true);
});

void test('releasing all lifts every held binding and releasing keys spares the mouse', (): void => {
  const tracker: BindingTracker = createBindingTracker();
  tracker.press('KeyW');
  tracker.press(LEFT);
  tracker.take();
  tracker.releaseKeys();
  assert.equal(tracker.isHeld('KeyW'), false);
  assert.equal(tracker.isHeld(LEFT), true);
  assert.deepEqual([...tracker.take().up], ['KeyW']);
  tracker.releaseAll();
  assert.equal(tracker.isHeld(LEFT), false);
  assert.deepEqual([...tracker.take().up], [LEFT]);
});

void test('a tap is pressed and lifted in the same turn without being held', (): void => {
  const tracker: BindingTracker = createBindingTracker();
  tracker.tap(LEFT);
  assert.equal(tracker.wasPressed(LEFT), true);
  assert.equal(tracker.isHeld(LEFT), false);
  const turn = tracker.take();
  assert.deepEqual([...turn.fresh], [LEFT]);
  assert.deepEqual([...turn.up], [LEFT]);
  assert.equal(tracker.wasPressed(LEFT), false);
});
