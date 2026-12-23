import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture } from 'three';
import { SHORE_NOISE, shoreNoisePixels } from './shore-ground.ts';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';
import { poolLevel } from './shore-pools.ts';

const noise: DataTexture = new DataTexture(shoreNoisePixels(), SHORE_NOISE.size, SHORE_NOISE.size);

void test('the dark rim of a pool ends, so the ground between pools is lighter than the ground beside them', (): void => {
  const levels: number[] = [];
  for (let x: number = -26; x <= 26; x += 1) for (let z: number = 14; z <= 62; z += 1) levels.push(poolLevel(noise, x, z));
  const past: number = levels.filter((level: number): boolean => level < -SHORE_GROUND_LOOK.pool.damp).length / levels.length;
  assert.ok(past > 0.25 && past < 0.75, `${past} of the shore lies past the rim of a pool`);
  const soaked: number = SHORE_GROUND_LOOK.pool.soaked;
  assert.ok(soaked > 0 && soaked < 1);
});

void test('the height under a pool is not cut off at its edge', (): void => {
  const { surface } = shoreGroundParts();
  assert.ok(surface.includes('level -= steep;'));
  assert.ok(!surface.includes('level = max('));
});
