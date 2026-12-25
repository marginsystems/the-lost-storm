import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { Rng } from '../../sim/rng.ts';
import { createRng } from '../../sim/rng.ts';
import type { GatherRing } from './gather-sparks.ts';
import { gatherSparks } from './gather-sparks.ts';
import type { Mote } from './hit-matter.ts';
import { SPARK_SPRAY } from './spark-spray.ts';

const STORM: Color = new Color('#9be1ff');
const HAND: GatherRing = { x: 4, y: 1.45, z: -2, count: 18, from: 1.25, to: 0, above: { min: -0.5, max: 0.75 }, size: { min: 0.14, max: 0.28 } };
const FLOOR: GatherRing = { ...HAND, y: 0.3, count: 9, from: 1.9, to: 0.55, above: { min: -0.15, max: 0 } };

interface Place {
  readonly out: number;
  readonly y: number;
}

function placeAt(mote: Mote, ring: GatherRing, age: number): Place {
  const flown: number = (1 - Math.exp(-mote.drag * age)) / mote.drag;
  return { out: Math.hypot(mote.x + mote.vx * flown - ring.x, mote.z + mote.vz * flown - ring.z), y: mote.y + mote.vy * flown };
}

function gathered(ring: GatherRing, duration: number = 0.2, density: number = 1): readonly Mote[] {
  const rng: Rng = createRng(3);
  return gatherSparks(ring, STORM, duration, density, (): number => rng.next());
}

void test('every spark starts on its ring and has reached the middle, or the closing arms, as its light ends', (): void => {
  for (const ring of [HAND, FLOOR]) {
    for (const duration of [0.14, 0.2, 0.9]) {
      const sparks: readonly Mote[] = gathered(ring, duration);
      assert.equal(sparks.length, ring.count);
      for (const spark of sparks) {
        const end: Place = placeAt(spark, ring, spark.life);
        assert.ok(Math.abs(placeAt(spark, ring, 0).out - ring.from) < 1e-6);
        assert.ok(Math.abs(end.out - ring.to) < 1e-6);
        assert.ok(Math.abs(end.y - ring.y) < 1e-6);
        assert.ok(spark.life <= duration);
      }
    }
  }
});

void test('they are thin streaks that move, never round dots', (): void => {
  for (const spark of gathered(HAND)) {
    assert.equal(spark.kind, 'streak');
    assert.ok(spark.drag > 0, 'the burst holds a mote with no drag where it starts');
    assert.ok(spark.size <= SPARK_SPRAY.thickest);
    assert.ok(Math.hypot(spark.vx, spark.vy, spark.vz) * spark.stretch > spark.size * 4);
  }
});

void test('some run hotter than the spell and the rest keep its colour', (): void => {
  const colors: ReadonlySet<number> = new Set<number>(gathered(HAND).map((spark: Mote): number => spark.color));
  assert.equal(colors.size, 2);
  assert.ok(colors.has(STORM.getHex()));
});

void test('a phone gathers fewer, and no wind-up or a setting of zero gathers none', (): void => {
  assert.equal(gathered(HAND, 0.2, 0.5).length, HAND.count / 2);
  assert.deepEqual(gathered(HAND, 0.2, 0), []);
  assert.deepEqual(gathered(HAND, 0), []);
});
