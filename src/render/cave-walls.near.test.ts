import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAVE_WALLS, nearRise, topShade } from './cave-walls.ts';

const ALONG: readonly number[] = Array.from({ length: 400 }, (_: unknown, index: number): number => index * 0.5);

void test('the rock between the camera and the hero steps up and down in blocks, but hardly rises over what the map allows', (): void => {
  const rises: readonly number[] = ALONG.map((along: number): number => nearRise(along, 0));
  assert.ok(Math.max(...rises) <= CAVE_WALLS.nearMost);
  assert.ok(Math.max(...rises) - Math.min(...rises) > 0.4);
  const steps: readonly number[] = rises.slice(1).map((rise: number, index: number): number => Math.abs(rise - (rises[index] ?? rise)));
  assert.ok(steps.some((step: number): boolean => step > 0.2), 'no block stands clear of the next');
});

void test('the rock nearest the camera sinks into the dark sooner than the rock behind the path', (): void => {
  for (const over of [0.5, 1, 2, 3]) assert.ok(topShade(over, 1) < topShade(over));
  assert.ok(Math.abs(topShade(0, 1) - topShade(0)) < 1e-9);
});
