import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Soup } from './mage-cloth-shape.ts';
import { bothLimbs, STAND_IN } from './mage-figure-stand-in.ts';
import { girthOf, type Field, type GirthPlan } from './mage-tailor.ts';

const PLAN: GirthPlan = { low: 1.262, high: 1.294, step: 0.004, angles: 36, middle: -0.026, reach: 0.07, passes: 0 };
const NECK: Soup = bothLimbs(STAND_IN.neck);

void test('a neck is measured at every height, as wide as it is', (): void => {
  const { rows } = girthOf(NECK, PLAN);
  assert.equal(rows.length, 9);
  for (const line of rows) for (const far of line) assert.ok(Math.abs(far - STAND_IN.neck.radius) < 0.0005, `${far}`);
});

void test('a height with no body all the way round it stops the build instead of tearing the cloth', (): void => {
  assert.throws((): Field => girthOf({ corners: new Float64Array() }, PLAN), /No body all the way round at height 1\.2620/);
  assert.throws((): Field => girthOf(NECK, { ...PLAN, high: STAND_IN.neck.to.y + 0.02 }), /No body all the way round at height 1\.3420/);
  assert.throws((): Field => girthOf(NECK, { ...PLAN, middle: -0.2, reach: 0.4 }), /No body all the way round at height 1\.2620/);
});
