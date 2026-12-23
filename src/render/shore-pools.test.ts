import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture } from 'three';
import { SHORE_NOISE, shoreNoisePixels } from './shore-ground.ts';
import { shoreGroundParts } from './shore-ground-shader.ts';
import { inPool, poolLevel, SHORE_POOLS } from './shore-pools.ts';

const noise: DataTexture = new DataTexture(shoreNoisePixels(), SHORE_NOISE.size, SHORE_NOISE.size);

void test('the shore has pools and dry ground, and the bank of a pool counts as the pool', (): void => {
  const spots: { readonly x: number; readonly z: number }[] = [];
  for (let x: number = -26; x <= 26; x += 1) for (let z: number = 6; z <= 62; z += 1) spots.push({ x, z });
  const wet: number = spots.filter(({ x, z }): boolean => inPool(noise, x, z)).length / spots.length;
  assert.ok(wet > 0.03 && wet < 0.4, `${wet} of the shore is pool`);
  assert.ok(spots.every(({ x, z }): boolean => inPool(noise, x, z) === poolLevel(noise, x, z) > -SHORE_POOLS.bank));
});

void test('the pools the grass keeps out of are shaped by the numbers the ground draws them with', (): void => {
  const { surface } = shoreGroundParts();
  assert.ok(surface.includes(`float hollow = wide.r * ${SHORE_POOLS.wide} + mid.r * ${SHORE_POOLS.mid};`));
  assert.match(surface, new RegExp(`float level = \\( 1\\.0 - hollow \\) - .* \\+ ${SHORE_POOLS.lift};`));
});
