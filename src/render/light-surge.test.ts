import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Surge } from './light-surge.ts';
import { CALM_SURGE, LIGHT_SURGE, surgeAt } from './light-surge.ts';

const FRAME: number = 1 / 60;

function frames(seconds: number): Surge[] {
  return Array.from({ length: Math.round(seconds / FRAME) + 1 }, (_: unknown, index: number): Surge => surgeAt(index * FRAME));
}

void test('a landing light starts low and bright, shoots past its height and settles', (): void => {
  const first: Surge = surgeAt(0);
  assert.ok(Math.abs(first.height - LIGHT_SURGE.startHeight) < 0.001);
  assert.ok(first.glow > 2.5);
  const heights: number[] = frames(1).map((entry: Surge): number => entry.height);
  assert.ok(Math.max(...heights) > 1.05 && Math.max(...heights) < 1.25);
  assert.ok(Math.abs((heights.at(-1) ?? 0) - 1) < 0.01);
});

void test('no frame of the surge jumps, and it ends exactly at rest', (): void => {
  const all: Surge[] = frames(LIGHT_SURGE.settled + 0.1);
  for (const [index, entry] of all.entries()) {
    const before: Surge | undefined = all[index - 1];
    if (before === undefined) continue;
    assert.ok(Math.abs(entry.height - before.height) < 0.13);
    assert.ok(Math.abs(entry.glow - before.glow) < 0.2);
  }
  assert.deepEqual(all.at(-1), CALM_SURGE);
});
