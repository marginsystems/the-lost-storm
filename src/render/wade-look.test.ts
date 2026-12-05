import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Wading } from './wade-look.ts';
import { stepWade, wadeDepth, waded, WADE_LOOK } from './wade-look.ts';

const FRAME = { dt: 1 / 60, frames: 60, largestStep: 0.12 } as const;

function run(wading: Wading, target: number): number[] {
  const values: number[] = [];
  for (let frame: number = 0; frame < FRAME.frames; frame += 1) {
    stepWade(wading, target, FRAME.dt);
    values.push(wading.value);
  }
  return values;
}

function largestStep(from: number, values: readonly number[]): number {
  let previous: number = from;
  let largest: number = 0;
  for (const value of values) {
    largest = Math.max(largest, Math.abs(value - previous));
    previous = value;
  }
  return largest;
}

void test('a body sinks into the water over several frames and settles there', (): void => {
  const wading: Wading = { value: 0, speed: 0 };
  const values: number[] = run(wading, 1);
  assert.ok(largestStep(0, values) < FRAME.largestStep);
  assert.ok((values[1] ?? 1) < 0.1);
  assert.equal(wading.value, 1);
});

void test('a body rises back out over several frames and is left dry', (): void => {
  const wading: Wading = { value: 1, speed: 0 };
  const values: number[] = run(wading, 0);
  assert.ok(largestStep(1, values) < FRAME.largestStep);
  assert.ok(waded(wading));
});

void test('a long frame is stepped in pieces and never throws the body past the water', (): void => {
  const wading: Wading = { value: 0, speed: 0 };
  stepWade(wading, 1, 0.25);
  assert.ok(wading.value > 0.5 && wading.value < 1.2);
});

void test('the depth is a small share of a short body and never more than the cap', (): void => {
  assert.ok(Math.abs(wadeDepth(1) - WADE_LOOK.heightShare) < 1e-9);
  assert.equal(wadeDepth(20), WADE_LOOK.depth);
  assert.equal(wadeDepth(-1), 0);
});
