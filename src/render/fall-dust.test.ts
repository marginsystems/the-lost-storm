import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALL_DUST, raiseFallDust } from './fall-dust.ts';
import type { BurstOptions } from './particles.ts';

function seen(size: number): BurstOptions[] {
  const bursts: BurstOptions[] = [];
  raiseFallDust({ burst: (options: BurstOptions): void => void bursts.push(options), setDensity: (): void => {}, update: (): void => {}, clear: (): void => {} }, { x: 2, z: 3, heading: 1, size });
  return bursts;
}

function reach(puffs: readonly BurstOptions[]): number {
  return Math.max(...puffs.map((puff: BurstOptions): number => Math.hypot(puff.x - 2, puff.z - 3)));
}

void test('dust leaves the fallen body in every direction, low to the floor and wider for a bigger body', (): void => {
  const small: BurstOptions[] = seen(1);
  assert.equal(small.length, FALL_DUST.puffs);
  assert.ok(Math.abs(small.reduce((sum: number, puff: BurstOptions): number => sum + puff.dirX, 0)) < 1e-6);
  for (const puff of small) {
    assert.ok(puff.y < 0.3);
    assert.ok((puff.x - 2) * puff.dirX + (puff.z - 3) * puff.dirZ > 0);
  }
  assert.ok(reach(seen(1.6)) > reach(small));
});
