import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectileDelivery } from '../content/types.ts';
import { volleyBolts } from './volley.ts';

const SHOT: ProjectileDelivery = { type: 'projectile', speed: 30, radius: 0.4, range: 17, pierce: 1, count: 1, spreadDegrees: 0, interval: 0 };

void test('a shot with no fan is laid out as it always was', (): void => {
  assert.deepEqual(volleyBolts(SHOT), [{ degrees: 0, shares: false }]);
  assert.deepEqual(volleyBolts({ ...SHOT, count: 3, spreadDegrees: 14 }), [{ degrees: -14, shares: false }, { degrees: 0, shares: false }, { degrees: 14, shares: false }]);
  assert.deepEqual(volleyBolts({ ...SHOT, count: 2, spreadDegrees: 12, oncePerVolley: true }), [{ degrees: -6, shares: true }, { degrees: 6, shares: true }]);
});

void test('fanned bolts spread six degrees apart around the shot and share its hits', (): void => {
  assert.deepEqual(volleyBolts({ ...SHOT, fan: 1 }), [{ degrees: -3, shares: true }, { degrees: 3, shares: true }]);
  assert.deepEqual(volleyBolts({ ...SHOT, fan: 4 }).map((bolt) => bolt.degrees), [-12, -6, 0, 6, 12]);
});

void test('a fan stays on the line of aim when the shot has an even number of its own bolts', (): void => {
  const bolts = volleyBolts({ ...SHOT, count: 2, spreadDegrees: 12, fan: 2 });
  assert.deepEqual(bolts.map((bolt) => bolt.degrees), [-6, -3, 3, 6]);
  assert.deepEqual(bolts.map((bolt) => bolt.shares), [true, true, true, false]);
});

void test('extra projectiles beside a fan keep hitting on their own', (): void => {
  const bolts = volleyBolts({ ...SHOT, count: 3, spreadDegrees: 14, fan: 2 });
  assert.deepEqual(bolts.map((bolt) => bolt.degrees), [-14, -6, 0, 6, 14]);
  assert.deepEqual(bolts.map((bolt) => bolt.shares), [false, true, true, true, false]);
});
