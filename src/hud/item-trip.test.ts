import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ItemStop, ItemTrip, TripStep } from './item-trip.ts';
import { planTrips, spotIn, tripEase, tripSteps } from './item-trip.ts';

type Stop = ItemStop<string, string>;

function stop(panel: string, cell: string, uid: number, base: string = 'blade'): Stop {
  return { panel, cell: `${panel}:${cell}`, uid, base };
}

function told(trips: readonly ItemTrip<string, string>[]): readonly string[] {
  return trips.map((trip: ItemTrip<string, string>): string => `${trip.from.cell} > ${trip.to.cell}${trip.joins ? ' joins' : ''}`);
}

void test('an item that leaves one panel and shows in another makes one trip', (): void => {
  assert.deepEqual(told(planTrips({ left: [stop('bag', '3', 7)], came: [stop('shop', 'back', 7)], grew: [] })), ['bag:3 > shop:back']);
});

void test('a sale starts at the bag, not at the copy the trader held up', (): void => {
  const left: readonly Stop[] = [stop('shop', 'offer', 7), stop('bag', '3', 7)];
  assert.deepEqual(told(planTrips({ left, came: [stop('shop', 'back', 7)], grew: [] })), ['bag:3 > shop:back']);
});

void test('two items that change places both travel, and one that only appears or only leaves does not', (): void => {
  const left: readonly Stop[] = [stop('bag', 'hand', 1), stop('bag', '4', 2), stop('bag', '9', 5, 'boots')];
  const came: readonly Stop[] = [stop('bag', 'hand', 2), stop('bag', '4', 1), stop('bag', '8', 6, 'gloves')];
  assert.deepEqual(told(planTrips({ left, came, grew: [] })), ['bag:4 > bag:hand', 'bag:hand > bag:4']);
});

void test('a bought good has a new number in the bag, so it is known by its kind', (): void => {
  const offer: Stop = stop('shop', 'good', 0, 'folded_hour');
  assert.deepEqual(told(planTrips({ left: [offer], came: [stop('bag', '5', 40, 'folded_hour')], grew: [] })), ['shop:good > bag:5']);
  assert.deepEqual(told(planTrips({ left: [offer], came: [], grew: [stop('bag', '5', 12, 'folded_hour')] })), ['shop:good > bag:5 joins']);
});

void test('a trip starts on the old cell, ends exactly on the new one and never turns back', (): void => {
  const steps: readonly TripStep[] = tripSteps({ x: 100, y: 300, size: 44 }, { x: 500, y: 200, size: 60 }, false);
  const first: TripStep | undefined = steps[0];
  const last: TripStep | undefined = steps.at(-1);
  assert.deepEqual([first?.x, first?.y, first?.size], [100, 300, 44]);
  assert.ok(last !== undefined && Math.abs(last.x - 500) < 1e-9 && Math.abs(last.y - 200) < 1e-9 && Math.abs(last.size - 60) < 1e-9);
  assert.equal(last.opacity, 1);
  for (const [index, step] of steps.entries()) assert.ok(step.x >= (steps[index - 1]?.x ?? 0), `step ${index}`);
  assert.ok(Math.min(...steps.map((step: TripStep): number => step.y)) < 200);
  assert.ok(tripEase(0.5) > 0.6);
});

void test('a trip to a cell scrolled out of sight ends at the edge of the list', (): void => {
  const clip = { left: 0, top: 100, right: 400, bottom: 300 };
  assert.deepEqual(spotIn({ left: 40, top: 500, right: 84, bottom: 544 }, clip), { x: 62, y: 300, size: 44 });
  assert.deepEqual(spotIn({ left: 40, top: 120, right: 84, bottom: 164 }, clip), { x: 62, y: 142, size: 44 });
});
