import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTurnStep, TURN_STEP, turnShare, type TurnStep } from './turn-step.ts';

const DT: number = 1 / 60;
const PIVOT: number = 11;

function run(step: TurnStep, frames: number, rate: number, walking: boolean): number {
  let largest: number = 0;
  for (let frame: number = 0; frame < frames; frame += 1) {
    const before: number = step.roll;
    step.step(DT, rate * DT, walking);
    largest = Math.max(largest, Math.abs(step.roll - before));
  }
  return largest;
}

void test('a gentle bend of the path asks for no turn step and a pivot asks for all of it', (): void => {
  assert.equal(Math.abs(turnShare(TURN_STEP.slowTurn)), 0);
  assert.equal(turnShare(PIVOT), 1);
  assert.equal(turnShare(-PIVOT), -1);
});

void test('a pivot steps round and banks into the turn on either side', (): void => {
  for (const side of [-1, 1]) {
    const step: TurnStep = createTurnStep();
    run(step, 12, side * PIVOT, true);
    assert.ok(step.share > 0.7);
    assert.ok(step.roll * side < -0.1);
    assert.ok(step.pitch > 0);
  }
});

void test('the bank never jumps in one frame and rests at exactly nothing after the turn', (): void => {
  const step: TurnStep = createTurnStep();
  const rising: number = run(step, 15, PIVOT, true);
  const falling: number = run(step, 90, 0, true);
  assert.ok(Math.max(rising, falling) < TURN_STEP.roll / 4);
  assert.equal(step.share, 0);
  assert.equal(Math.abs(step.roll), 0);
});

void test('a body that is not walking only settles, and a frozen frame changes nothing', (): void => {
  const step: TurnStep = createTurnStep();
  run(step, 20, PIVOT, false);
  assert.equal(step.share, 0);
  run(step, 12, PIVOT, true);
  const held: number = step.roll;
  step.step(0, PIVOT, true);
  assert.equal(step.roll, held);
});
