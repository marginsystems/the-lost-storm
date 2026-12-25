import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { Rng } from '../../sim/rng.ts';
import { createRng } from '../../sim/rng.ts';
import { HIT_BURST } from './hit-burst.ts';
import type { Mote } from './hit-matter.ts';
import { SLAM_SOOT, slamSoot } from './slam-soot.ts';

const RADIUS: number = 4.6;

function sootOf(radius: number, light: number = 1, density: number = 1): readonly Mote[] {
  const rng: Rng = createRng(5);
  return slamSoot(2, -3, radius, light, density, (): number => rng.next());
}

function reachOf(mote: Mote): number {
  const flown: number = (1 - Math.exp(-mote.drag * mote.life)) / mote.drag;
  return Math.hypot(mote.x + mote.vx * flown - 2, mote.z + mote.vz * flown + 3);
}

function widest(soot: readonly Mote[]): number {
  return Math.max(...soot.map((mote: Mote): number => mote.size * (1 + HIT_BURST.puffGrow)));
}

void test('the soot of a fire slam is dark broken puffs, never a round glow', (): void => {
  const soot: readonly Mote[] = sootOf(RADIUS);
  assert.equal(soot.length, SLAM_SOOT.clouds);
  for (const mote of soot) {
    assert.equal(mote.kind, 'puff');
    assert.ok(mote.cover > 0);
    const { r, g, b } = new Color(mote.color);
    assert.ok(Math.max(r, g, b) * mote.glow < 0.1, 'soot does not shine');
    assert.ok(r > b, 'soot is warm, not grey stone dust');
  }
});

void test('it runs outward all around and stays inside the reach of the slam', (): void => {
  for (const radius of [0.6, 2.5, RADIUS, 9]) {
    const soot: readonly Mote[] = sootOf(radius);
    for (const mote of soot) {
      assert.ok((mote.x - 2) * mote.vx + (mote.z + 3) * mote.vz > 0);
      assert.ok(reachOf(mote) <= radius, `${radius}`);
    }
    const quarters: Set<string> = new Set<string>(soot.map((mote: Mote): string => `${mote.vx > 0} ${mote.vz > 0}`));
    assert.equal(quarters.size, 4);
  }
});

void test('a small slam throws smaller soot, and a dim one lets it go sooner', (): void => {
  assert.ok(widest(sootOf(0.6)) < widest(sootOf(RADIUS)) / 2);
  assert.ok(widest(sootOf(9)) <= 1);
  for (const mote of sootOf(RADIUS, 0)) assert.equal(mote.life, SLAM_SOOT.lifeMin);
  for (const mote of sootOf(RADIUS, 2)) assert.ok(mote.life <= SLAM_SOOT.lifeMax);
});

void test('a phone throws less of it and a setting of zero none', (): void => {
  assert.equal(sootOf(RADIUS, 1, 0.5).length, SLAM_SOOT.clouds / 2);
  assert.deepEqual(sootOf(RADIUS, 1, 0), []);
});
