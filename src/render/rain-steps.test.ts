import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector4 } from 'three';
import type { ZoneDef } from '../../sim/content/types.ts';
import { arena } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { clearRainSteps, disturbWater, pressRain, PUDDLES, puddleDepth, RAIN_STEPS, WAKE } from './rain-steps.ts';

void test('paired waves leave a foot in the direction of travel and the oldest pair retires together', (): void => {
  clearRainSteps();
  pressRain(3, 5, 2, 0, 1, WAKE.step);
  const heel = must(RAIN_STEPS[0], 'heel');
  const toe = must(RAIN_STEPS[1], 'toe');
  assert.deepEqual(heel.toArray(), [3 - WAKE.apart, 5, 1, WAKE.step]);
  assert.deepEqual(toe.toArray(), [3 + WAKE.apart, 5, 1 + WAKE.delay, WAKE.heel]);
  for (let i: number = 0; i < WAKE.pairs; i += 1) pressRain(8, 9, 0, 0, i + 2, WAKE.impact);
  assert.equal(heel.z, WAKE.pairs + 1);
  assert.equal(toe.z, WAKE.pairs + 1 + WAKE.delay);
  assert.ok(heel.y < 9 && toe.y > 9);
  assert.ok(RAIN_STEPS.every((slot: Vector4): boolean => slot.w > 0));
  clearRainSteps();
  assert.ok(RAIN_STEPS.every((slot: Vector4): boolean => slot.w === 0));
});

void test('wet weather fills depressions while dry banks remain and the waterline is continuous over cell boundaries', (): void => {
  let pools: number = 0;
  let banks: number = 0;
  for (let x: number = -10; x < 30; x++) {
    for (let z: number = -10; z < 30; z++) {
      const depth: number = puddleDepth(x, z, 0.8);
      if (depth > PUDDLES.deep) pools++;
      if (depth < -PUDDLES.bank) banks++;
      assert.ok(depth > puddleDepth(x, z, 0.4));
      assert.ok(Math.abs(depth - puddleDepth(x + 1e-5, z, 0.8)) < 1e-4);
    }
  }
  assert.ok(pools > 200);
  assert.ok(banks > 400);
});

void test('a foot on a dry cobble bank leaves no wake, but a foot in a flooded tile always displaces water', (): void => {
  clearRainSteps();
  const zone: ZoneDef = arena(1).zone;
  const wet: number = 0.7;
  const street: ZoneDef = { ...zone, kind: 'wild', floors: { '.': 'cobble' }, terrain: null, weather: { ...zone.weather, wet } };
  const water: ZoneDef = { ...street, floors: { '.': 'sluice_water' } };
  const heel: Vector4 = must(RAIN_STEPS[0], 'first heel');
  const x: number = 12;
  const z: number = must(Array.from({ length: 22 }, (_: unknown, i: number): number => i + 1).find((k: number): boolean => puddleDepth(x, k, wet) < -PUDDLES.bank), 'bank');
  assert.equal(disturbWater(street, x, z, 1, 0, 4, WAKE.step), false);
  assert.equal(heel.w, 0);
  assert.equal(disturbWater(water, x, z, 1, 0, 4, WAKE.heavy), true);
  assert.equal(heel.w, WAKE.heavy);
  clearRainSteps();
});
