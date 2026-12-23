import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStep } from './reward-flight.ts';
import { flightSteps, REWARD_FLIGHT } from './reward-flight.ts';

const FROM = { x: 860, y: 430 } as const;
const TO = { x: 684, y: 974 } as const;

void test('a reward starts exactly where the item lay and ends on the button it belongs to', (): void => {
  const steps: readonly FlightStep[] = flightSteps(FROM, TO);
  assert.equal(steps.length, REWARD_FLIGHT.steps + 1);
  assert.deepEqual({ x: steps[0]?.x, y: steps[0]?.y }, FROM);
  const last: FlightStep | undefined = steps.at(-1);
  assert.ok(last !== undefined && Math.abs(last.x - TO.x) < 1e-6 && Math.abs(last.y - TO.y) < 1e-6);
  assert.equal(last.opacity, 0);
});

void test('it lifts first, then falls into the button faster and faster, and shrinks on the way', (): void => {
  const steps: readonly FlightStep[] = flightSteps(FROM, TO);
  assert.ok(Math.min(...steps.map((step: FlightStep): number => step.y)) < FROM.y);
  const falls: number[] = steps.flatMap((step: FlightStep, index: number): number[] => {
    const before: FlightStep | undefined = steps[index - 1];
    return before === undefined ? [] : [step.y - before.y];
  });
  assert.ok((falls.at(-1) ?? 0) > (falls[Math.floor(falls.length / 2)] ?? 0));
  assert.ok((steps.at(-1)?.scale ?? 1) < 0.5);
  assert.ok(Math.max(...steps.map((step: FlightStep): number => step.scale)) > 1.1);
});

void test('it reaches a button above it too, as on a phone', (): void => {
  const steps: readonly FlightStep[] = flightSteps({ x: 195, y: 420 }, { x: 330, y: 40 });
  assert.ok(Math.abs((steps.at(-1)?.y ?? 0) - 40) < 1e-6);
});
