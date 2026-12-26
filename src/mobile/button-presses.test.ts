import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Command } from '../../sim/world/types.ts';
import { createButtonPresses } from './button-presses.ts';
import { buttonKey } from './touch-map.ts';
import type { TouchButton } from './touch-map.ts';

const skill: Extract<TouchButton, { kind: 'skill' }> = { kind: 'skill', slot: 2, filled: true };
const flask: TouchButton = { kind: 'flask', slot: 2, label: 'Life' };

void test('two touches on one skill start one hold and only the last lift ends it', (): void => {
  const presses = createButtonPresses();
  presses.press(skill);
  assert.deepEqual([...presses.take()], [buttonKey(skill)]);
  presses.press(skill);
  assert.equal(presses.take().size, 0);
  assert.equal(presses.release(skill, false), false);
  assert.equal(presses.held(skill), true);
  assert.equal(presses.lifted.size, 0);
  assert.equal(presses.release(skill, true), true);
  assert.equal(presses.held(skill), false);
  assert.deepEqual([...presses.lifted], [skill.slot]);
});

void test('a cancelled touch before collection does not cast or consume a flask', (): void => {
  const presses = createButtonPresses();
  for (const button of [skill, flask]) {
    presses.press(button);
    presses.release(button, true);
  }
  assert.equal(presses.take().size, 0);
  assert.equal(presses.lifted.size, 0);
});

void test('a completed short tap survives a later cancellation and releases after the cast', (): void => {
  const presses = createButtonPresses();
  const commands: Command[] = [];
  presses.press(skill);
  presses.release(skill, false);
  presses.press(skill);
  presses.release(skill, true);
  assert.deepEqual([...presses.take()], [buttonKey(skill)]);
  presses.hold(skill, commands);
  assert.deepEqual(commands, [{ type: 'hold', slot: skill.slot, down: true }]);
  assert.deepEqual([...presses.lifted], [skill.slot]);
  assert.equal(presses.take().size, 0);
});

void test('lifting and pressing again between frames releases the old hold before the new one', (): void => {
  const presses = createButtonPresses();
  const commands: Command[] = [];
  presses.press(skill);
  presses.take();
  presses.release(skill, false);
  presses.press(skill);
  assert.deepEqual([...presses.take()], [buttonKey(skill)]);
  presses.hold(skill, commands);
  assert.deepEqual(commands, [{ type: 'hold', slot: skill.slot, down: false }, { type: 'hold', slot: skill.slot, down: true }]);
  assert.equal(presses.lifted.size, 0);
  assert.equal(presses.held(skill), true);
});

void test('a rebuilt button retains its touches by key and a removed skill releases independently', (): void => {
  const presses = createButtonPresses();
  presses.press(skill);
  presses.press(flask);
  presses.take();
  assert.equal(presses.held({ ...skill }), true);
  presses.drop({ ...skill });
  assert.equal(presses.held(skill), false);
  assert.equal(presses.held(flask), true);
  assert.deepEqual([...presses.lifted], [skill.slot]);
});

void test('blur drops pending taps and releases held skills once', (): void => {
  const presses = createButtonPresses();
  presses.press(skill);
  presses.press(skill);
  presses.take();
  presses.press(flask);
  presses.release(flask, false);
  presses.reset();
  assert.equal(presses.held(skill), false);
  assert.equal(presses.take().size, 0);
  assert.deepEqual([...presses.lifted], [skill.slot]);
});

void test('cancelling one finger before collection discards the whole pending press', (): void => {
  for (const button of [skill, flask]) {
    for (const frameBetweenLifts of [false, true]) {
      const presses = createButtonPresses();
      presses.press(button);
      presses.press(button);
      assert.equal(presses.release(button, true), false);
      if (frameBetweenLifts) assert.equal(presses.take().size, 0);
      assert.equal(presses.held(button), false);
      assert.equal(presses.release(button, false), true);
      assert.equal(presses.take().size, 0);
      assert.equal(presses.lifted.size, 0);
      presses.press(button);
      assert.ok(presses.take().has(buttonKey(button)));
    }
  }
});

void test('cancelling one finger after a skill starts leaves the other finger in control', (): void => {
  const presses = createButtonPresses();
  presses.press(skill);
  presses.take();
  presses.press(skill);
  assert.equal(presses.release(skill, true), false);
  assert.ok(presses.held(skill));
  assert.equal(presses.lifted.size, 0);
  presses.release(skill, false);
  assert.deepEqual([...presses.lifted], [skill.slot]);
});
