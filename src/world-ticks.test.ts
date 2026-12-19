import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_STEP } from '../sim/world/step.ts';
import type { WorldEvent } from '../sim/world/types.ts';
import { changedZone, worldTicks } from './world-ticks.ts';

const CHANGED: WorldEvent = { type: 'zone_changed', from: 'hideout', to: 'the_landing' };

void test('a long frame is cut into steps no longer than the sim allows, and they add up', (): void => {
  const steps: number[] = [];
  worldTicks(MAX_STEP * 2.5, (step: number): readonly WorldEvent[] => {
    steps.push(step);
    return [];
  });
  assert.equal(steps.length, 3);
  assert.ok(steps.every((step: number): boolean => step <= MAX_STEP));
  assert.ok(Math.abs(steps.reduce((sum: number, step: number): number => sum + step, 0) - MAX_STEP * 2.5) < 1e-9);
});

void test('a frame with no time in it takes no step', (): void => {
  worldTicks(0, (): readonly WorldEvent[] => assert.fail('no step was due'));
});

void test('a zone change ends the frame, so the old zone takes no more steps', (): void => {
  let taken: number = 0;
  const events: WorldEvent[] = worldTicks(MAX_STEP * 4, (): readonly WorldEvent[] => {
    taken += 1;
    return taken === 2 ? [CHANGED] : [];
  });
  assert.equal(taken, 2);
  assert.deepEqual(events, [CHANGED]);
  assert.ok(changedZone(events));
});
