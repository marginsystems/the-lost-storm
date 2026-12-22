import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectileDelivery, SkillDef } from '../content/types.ts';
import { loadContent } from '../content/content.ts';
import type { FlightPlan } from './flight.ts';
import { FLIGHT, flightPlan, flightReach, flightSpeed, flightTravel, flownAt, flownFor } from './flight.ts';

const FRAME: number = 1 / 60;

function shotsOf(): readonly { readonly id: string; readonly delivery: ProjectileDelivery }[] {
  return [...loadContent().skills.values()].flatMap((skill: SkillDef) => (skill.delivery.type === 'projectile' ? [{ id: skill.id, delivery: skill.delivery }] : []));
}

function fly(delivery: ProjectileDelivery, dt: number): { readonly seconds: number; readonly steps: readonly number[] } {
  let left: number = delivery.range;
  let seconds: number = 0;
  const steps: number[] = [];
  while (left > 0 && seconds < 30) {
    const travel: number = flightTravel(delivery, left, dt);
    steps.push(travel);
    left -= travel;
    seconds += dt;
  }
  return { seconds, steps };
}

void test('every shot in the game gathers speed, then slows before it lands, and never stops on the way', (): void => {
  const shots = shotsOf();
  assert.ok(shots.length > 30);
  for (const { id, delivery } of shots) {
    const launch: number = flightSpeed(delivery, delivery.range);
    const middle: number = flightSpeed(delivery, delivery.range / 2);
    const landing: number = flightSpeed(delivery, 0);
    assert.ok(Math.abs(launch - middle * FLIGHT.launch) < 1e-3, `${id} launches at ${launch} against ${middle}`);
    assert.ok(Math.abs(landing - middle * FLIGHT.arrive) < 1e-3, `${id} lands at ${landing} against ${middle}`);
    assert.ok(middle > delivery.speed && middle < delivery.speed * 1.3, `${id} cruises at ${middle}`);
  }
});

void test('a full flight takes as long as the speed in its data says, at any frame rate', (): void => {
  for (const { id, delivery } of shotsOf()) {
    const expected: number = delivery.range / delivery.speed;
    for (const dt of [1 / 144, FRAME, 1 / 20]) {
      const { seconds } = fly(delivery, dt);
      assert.ok(Math.abs(seconds - expected) <= dt * 1.01, `${id} took ${seconds} of ${expected} at ${dt}`);
    }
  }
});

void test('the speed changes gradually from frame to frame', (): void => {
  for (const { id, delivery } of shotsOf()) {
    const { steps } = fly(delivery, 1 / 240);
    const cruise: number = Math.max(...steps);
    for (let index: number = 1; index < steps.length - 1; index += 1) {
      const change: number = Math.abs((steps[index] ?? 0) - (steps[index - 1] ?? 0));
      assert.ok(change < cruise * 0.05, `${id} jumps at step ${index}`);
    }
  }
});

void test('time and distance along a flight are inverses and rise together', (): void => {
  const plan: FlightPlan = flightPlan(13, 20);
  let last: number = -1;
  for (let step: number = 0; step <= 50; step += 1) {
    const time: number = (plan.seconds * step) / 50;
    const flown: number = flownAt(plan, time);
    assert.ok(Math.abs(flownFor(plan, flown) - time) < 1e-6);
    assert.ok(flown > last);
    last = flown;
  }
  assert.ok(Math.abs(last - 20) < 1e-9);
});

void test('a shot that must stand still in slowed time does not move, and one past its range is over', (): void => {
  const first = shotsOf()[0];
  assert.ok(first !== undefined);
  assert.equal(flightTravel(first.delivery, 4, 0), 0);
  assert.equal(flightTravel(first.delivery, 0.001, FRAME), 0.001);
});

void test('a reach by age follows the same curve and runs on past the end at the plain speed', (): void => {
  assert.equal(flightReach(0, 10, 20), 0);
  assert.equal(flightReach(-1, 10, 20), -10);
  assert.ok(flightReach(0.2, 10, 20) < 2);
  assert.ok(Math.abs(flightReach(2, 10, 20) - 20) < 1e-6);
  assert.ok(Math.abs(flightReach(2.5, 10, 20) - 25) < 1e-6);
});
