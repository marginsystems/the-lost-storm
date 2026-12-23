import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGateSharpness, GATE_SHARPNESS } from './sharpness.ts';
import type { GateSharpness } from './sharpness.ts';

const FAST: number = 1000 / 60;
const LEAST: number = GATE_SHARPNESS.scales[GATE_SHARPNESS.scales.length - 1] ?? 0;

function run(made: GateSharpness, frames: number, step: (scale: number) => number): readonly number[] {
  return Array.from({ length: frames }, (): number => {
    made.frame(step(made.scale()));
    return made.scale();
  });
}

void test('a gate that keeps up is always drawn at full sharpness', (): void => {
  assert.ok(run(createGateSharpness(), 2000, (): number => FAST).every((scale: number): boolean => scale === 1));
});

void test('a graphics chip that is too slow gets fewer pixels until it keeps up, and is not asked for more over and over', (): void => {
  const made: GateSharpness = createGateSharpness();
  const seen: readonly number[] = run(made, 6000, (scale: number): number => (scale > 0.7 ? 50 * scale * scale : FAST));
  assert.equal(seen.at(-1), 0.64);
  assert.ok(seen.slice(1500).every((scale: number): boolean => scale === 0.64));
});

void test('a chip that is slow at every size stays at the smallest once each step has helped', (): void => {
  const seen: readonly number[] = run(createGateSharpness(), 1200, (scale: number): number => 99 * scale * scale + 5);
  assert.equal(seen.at(-1), LEAST);
});

void test('a heavy moment while the world loads never leaves the gate soft', (): void => {
  const made: GateSharpness = createGateSharpness();
  run(made, 90, (): number => 45);
  assert.equal(run(made, 1200, (): number => FAST).at(-1), 1);
});

void test('a screen held at thirty frames a second keeps the full picture, because fewer pixels would not make it faster', (): void => {
  const made: GateSharpness = createGateSharpness();
  run(made, 400, (): number => 1000 / 30);
  assert.ok(run(made, 2000, (): number => 1000 / 30).every((scale: number): boolean => scale === 1));
});
