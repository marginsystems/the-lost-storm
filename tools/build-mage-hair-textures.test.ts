import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strandEnd } from './build-mage-hair-textures.ts';

const SEEDS: readonly number[] = [0, 17.31, 86.55, 173.1];
const ACROSS: readonly number[] = [-0.9, -0.5, 0, 0.5, 0.9];

void test('a lock is solid at the root and gone at the very end', (): void => {
  for (const seed of SEEDS) {
    for (const across of ACROSS) {
      assert.equal(strandEnd(across, 0.1, seed, true), 1);
      assert.equal(strandEnd(across, 1, seed, true), 0);
    }
  }
});

void test('strands end at different lengths instead of along one line', (): void => {
  for (const seed of SEEDS) {
    const lengths: Set<number> = new Set<number>();
    for (let across: number = -0.6; across <= 0.6; across += 0.05) {
      let along: number = 0;
      while (along < 1 && strandEnd(across, along, seed, false) > 0.5) along += 0.01;
      lengths.add(Math.round(along * 100));
    }
    assert.ok(lengths.size >= 4, `seed ${seed} ends at ${[...lengths].join(' ')}`);
  }
});

function thinned(frayed: boolean): number {
  return SEEDS.filter((seed: number): boolean => strandEnd(0.97, 0.6, seed, frayed) < 1).length;
}

void test('only a long lock frays along its sides', (): void => {
  assert.equal(thinned(false), 0);
  assert.ok(thinned(true) > 0);
});
