import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { radians, type Soup } from './mage-cloth-shape.ts';
import { drawnIn, RIBS } from './mage-ribs.ts';

const TOP = { radius: 0.1, low: 1.03, high: 1.12, columns: 64 } as const;

function cloth(): Soup {
  const at = (column: number, height: number): readonly number[] => [Math.sin(radians((column * 360) / TOP.columns)) * TOP.radius, height, RIBS.middle + Math.cos(radians((column * 360) / TOP.columns)) * TOP.radius];
  return { corners: Float64Array.from(Array.from({ length: TOP.columns }, (_: unknown, column: number): readonly number[] => [at(column, TOP.low), at(column + 1, TOP.low), at(column + 1, TOP.high), at(column, TOP.low), at(column + 1, TOP.high), at(column, TOP.high)].flat()).flat()) };
}

function outAt(height: number, far: number): number {
  const moved: Vector3 = drawnIn(new Vector3(far, height, RIBS.middle), cloth());
  assert.equal(moved.y, height);
  assert.ok(Math.abs(moved.z - RIBS.middle) < 1e-12);
  return moved.x;
}

void test('her skin is drawn in under the top it would show through, and nowhere else', (): void => {
  for (const height of [RIBS.low, 1.06, RIBS.covered]) assert.ok(Math.abs(outAt(height, 0.0995) - (TOP.radius - RIBS.under)) < 1e-9, `${height}`);
  for (const height of [RIBS.low - 0.001, RIBS.open + 0.001]) assert.equal(outAt(height, 0.0995), 0.0995);
  assert.equal(outAt(1.06, 0.09), 0.09);
});

void test('it eases out towards the armhole and a second pass changes nothing', (): void => {
  const heights: readonly number[] = Array.from({ length: 16 }, (_: unknown, step: number): number => RIBS.covered + ((RIBS.open - RIBS.covered) * step) / 15);
  const outs: readonly number[] = heights.map((height: number): number => outAt(height, 0.1));
  for (const [step, out] of outs.entries()) {
    assert.ok(out >= (outs[step - 1] ?? 0) - 1e-12, `step ${step}`);
    assert.ok(Math.abs(outAt(heights[step] ?? 0, out) - out) < 1e-12);
  }
  assert.equal(outs.at(-1), 0.1);
});
