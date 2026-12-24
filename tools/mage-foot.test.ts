import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vector3 } from 'three';
import { must } from '../test/support.ts';
import { FOOT, footCloth, footPoint, lastOf, middleOf, sectionAt, turnAt, type Last, type ToePlan } from './mage-foot.ts';

const TOE: ToePlan = { long: 0.055, half: 0.022, high: 0.032, low: 0.005, spring: 0.004, taper: 0.8, blunt: 0.6 };
const LAST: Last = lastOf(TOE);
const TURNS: readonly number[] = Array.from({ length: 24 }, (_: unknown, index: number): number => turnAt(index, 24));
const LIFT: number = 0.002;
const NEAR = { along: 0.05, turn: 1 } as const;

void test('a foot runs from the ankle to one closed point at the toe, ahead of it and above the floor', (): void => {
  const end: number = LAST.length - 1;
  const [ankle, tip]: readonly [Vector3, Vector3] = [footPoint(LAST, 0, 0), footPoint(LAST, end, 0)];
  for (const turn of TURNS) assert.ok(footPoint(LAST, end, turn).distanceTo(tip) < 1e-6, `${turn}`);
  assert.ok(ankle.y > 0.19 && tip.z > ankle.z + 0.1);
  for (let along: number = 0; along <= end; along += 0.25) for (const turn of TURNS) assert.ok(footPoint(LAST, along, turn).y > 0, `${along}, ${turn}`);
});

function outwardAt(along: number, turn: number): Vector3 {
  const onward: Vector3 = footPoint(LAST, along + NEAR.along, turn).sub(footPoint(LAST, along - NEAR.along, turn));
  const around: Vector3 = footPoint(LAST, along, turn + NEAR.turn).sub(footPoint(LAST, along, turn - NEAR.turn));
  return onward.cross(around).normalize();
}

void test('a lifted foot lies around the bare one everywhere, over the tips of the toes too', (): void => {
  const over: Last = lastOf(TOE, LIFT);
  for (let along: number = 0.5; along < LAST.length - 1.5; along += 0.5) {
    for (const turn of TURNS) {
      const out: number = footPoint(over, along, turn).sub(footPoint(LAST, along, turn)).dot(outwardAt(along, turn));
      assert.ok(out > LIFT * 0.25 && out < LIFT * 1.4, `${out} at ${along}, ${turn}`);
    }
  }
});

void test('the foot flows: a small step along it is a small step in space', (): void => {
  for (const turn of TURNS) {
    for (let along: number = 0; along < LAST.length - 1; along += 0.1) {
      assert.ok(footPoint(LAST, along, turn).distanceTo(footPoint(LAST, along + 0.1, turn)) < 0.006, `${along}, ${turn}`);
    }
  }
});

interface Bone {
  readonly out: number;
  readonly high: number;
}

function boneOn(side: 1 | -1): Bone {
  const spots: readonly Bone[] = Array.from({ length: 60 }, (_: unknown, index: number): Bone => {
    const at: Vector3 = footPoint(LAST, 3 + index / 20, side * 90);
    return { out: Math.abs(at.x - middleOf(at.z)) - sectionAt(LAST, 3 + index / 20).half, high: at.y };
  });
  return spots.reduce((most: Bone, spot: Bone): Bone => (spot.out > most.out ? spot : most));
}

void test('an ankle bone stands out on either side of the foot, the inner one higher up than the outer one', (): void => {
  assert.deepEqual(FOOT.ankle.map(({ side }): number => side), [1, -1]);
  assert.ok(footPoint(LAST, 5, 90).x > footPoint(LAST, 5, -90).x && footPoint(LAST, 5, -90).x > 0);
  const [outer, inner]: readonly [Bone, Bone] = [boneOn(1), boneOn(-1)];
  assert.ok(outer.out > 0.001 && inner.out > 0.0005, `${outer.out} and ${inner.out}`);
  assert.ok(inner.high > outer.high + 0.004, `${inner.high} is not above ${outer.high}`);
});

void test('a cloth over the foot closes on its own seam', (): void => {
  const { grid } = footCloth(LAST, (): readonly number[] => [0, 4, 8, 12]);
  assert.equal(grid.length, 4);
  for (const row of grid) {
    assert.equal(row.length, FOOT.columns + 1);
    assert.ok(must(row[0], 'first').distanceTo(must(row[FOOT.columns], 'last')) < 1e-9);
  }
});
