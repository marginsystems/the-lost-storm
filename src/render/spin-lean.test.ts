import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSpinLean, type SpinLean } from './spin-lean.ts';

void test('a spinning body leans the way it travels and stands up again after the spin', () => {
  const lean: SpinLean = createSpinLean();
  lean.aim(0.3, 0);
  for (let frame: number = 0; frame < 120; frame += 1) lean.step(1 / 60, true);
  assert.ok(Math.abs(lean.pitch(0) - 0.3) < 0.01);
  assert.ok(Math.abs(lean.roll(0)) < 0.01);
  assert.ok(Math.abs(lean.roll(Math.PI / 2) - 0.3) < 0.01);
  for (let frame: number = 0; frame < 240; frame += 1) lean.step(1 / 60, false);
  assert.ok(Math.abs(lean.pitch(0)) < 0.01);
});
