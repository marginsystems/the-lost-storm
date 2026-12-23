import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FindLight } from './shore-find.ts';
import { createFindLight, SHORE_FIND, stepFindLight } from './shore-find.ts';

const STEP: number = 1 / 60;

function run(light: FindLight, find: { readonly x: number; readonly z: number } | null, seconds: number): number[] {
  return Array.from({ length: Math.round(seconds / STEP) }, (): number => {
    stepFindLight(light, find, STEP);
    return light.shown.z;
  });
}

void test('the clouds open over the thing to find where it lies, and never in one frame', (): void => {
  const light: FindLight = createFindLight();
  const shares: number[] = run(light, { x: 2, z: 11 }, 2 / SHORE_FIND.open);
  assert.deepEqual([light.shown.x, light.shown.y, light.shown.z], [2, 11, 1]);
  shares.reduce((before: number, now: number): number => {
    assert.ok(now >= before && now - before <= SHORE_FIND.open * STEP + 1e-9);
    return now;
  }, 0);
});

void test('the clouds close where they stood before they open over another find', (): void => {
  const light: FindLight = createFindLight();
  run(light, { x: 0, z: 1 }, 2);
  stepFindLight(light, { x: 1, z: 10 }, STEP);
  assert.deepEqual([light.shown.x, light.shown.y], [0, 1]);
  assert.ok(light.shown.z < 1);
  run(light, { x: 1, z: 10 }, 3);
  assert.deepEqual([light.shown.x, light.shown.y, light.shown.z], [1, 10, 1]);
});

void test('the clouds close once the find is taken', (): void => {
  const light: FindLight = createFindLight();
  run(light, { x: 0, z: 1 }, 2);
  run(light, null, 1);
  assert.equal(light.shown.z, 0);
});
