import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TossPose } from './loot-toss.ts';
import { AT_REST, impactIn, TOSS, tossPose } from './loot-toss.ts';

const FRAME: number = 1 / 60;

function poses(seed: number): TossPose[] {
  return Array.from({ length: Math.ceil((TOSS.rest + 0.1) / FRAME) }, (_: unknown, index: number): TossPose => tossPose(index * FRAME, seed));
}

void test('an item leaves the body, arcs, bounces three times lower each time and comes to rest where it landed', (): void => {
  const all: TossPose[] = poses(0.3);
  assert.equal(all.at(0)?.share, 0);
  assert.equal(all.at(0)?.height, 0);
  const peaks: number[] = all.flatMap((pose: TossPose, index: number): number[] => {
    const before: number = all[index - 1]?.height ?? 0;
    const after: number = all[index + 1]?.height ?? 0;
    return pose.height > before && pose.height >= after && pose.height > 0.01 ? [pose.height] : [];
  });
  assert.equal(peaks.length, 4);
  for (const [index, peak] of peaks.entries()) if (index > 0) assert.ok(peak < (peaks[index - 1] ?? 0) / 2);
  assert.deepEqual(all.at(-1), AT_REST);
});

void test('it never sinks, never slides back and never snaps between two frames', (): void => {
  for (const seed of [0, 0.5, 1]) {
    const all: TossPose[] = poses(seed);
    for (const [index, pose] of all.entries()) {
      const before: TossPose | undefined = all[index - 1];
      assert.ok(pose.height >= 0);
      if (before === undefined) continue;
      assert.ok(pose.share >= before.share);
      assert.ok(pose.share - before.share < 0.05);
      assert.ok(Math.abs(pose.tilt - before.tilt) < 0.5);
      assert.ok(Math.abs(pose.roll - before.roll) < 0.2);
    }
  }
});

void test('each touch of the ground is reported once, weaker every time, and an item that was already lying there reports none', (): void => {
  const hits: number[] = [];
  for (let age: number = FRAME; age < 2; age += FRAME) {
    const strength: number = impactIn(age - FRAME, age);
    if (strength > 0) hits.push(strength);
  }
  assert.deepEqual(hits, [...TOSS.strengths]);
  assert.equal(impactIn(30, 30 + FRAME), 0);
});
