import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeClock, FakeTimers } from '../../test/backend-support.ts';
import type { FirstSkill } from './first-skill.ts';
import { createFirstSkill, FIRST_SKILL } from './first-skill.ts';

interface Bench {
  readonly first: FirstSkill;
  readonly panel: EventTarget;
  readonly wait: (ms: number) => Promise<void>;
  readonly closed: () => number;
}

function bench(neverCast: boolean): Bench {
  const clock: FakeClock = createFakeClock();
  const fake: FakeTimers = createFakeTimers(clock);
  const panel: EventTarget = new EventTarget();
  let closed: number = 0;
  const first: FirstSkill = createFirstSkill({ panel, timers: fake.timers, neverCast: (): boolean => neverCast, close: (): void => void (closed += 1) });
  return { first, panel, wait: (ms: number): Promise<void> => fake.advance(ms), closed: (): number => closed };
}

void test('the tree closes by itself shortly after a new player has chosen the first skill', async (): Promise<void> => {
  const { first, wait, closed } = bench(true);
  first.chosen('ghost_wave');
  await wait(FIRST_SKILL.restMs - 1);
  assert.equal(closed(), 0);
  await wait(1);
  assert.equal(closed(), 1);
  await wait(FIRST_SKILL.restMs * 3);
  assert.equal(closed(), 1);
});

void test('a player who has cast from the bar before keeps the tree open', async (): Promise<void> => {
  const { first, wait, closed } = bench(false);
  first.chosen('ghost_wave');
  await wait(FIRST_SKILL.restMs * 2);
  assert.equal(closed(), 0);
});

void test('a place that teaches no skill keeps the tree open', async (): Promise<void> => {
  const { first, wait, closed } = bench(true);
  first.chosen(null);
  await wait(FIRST_SKILL.restMs * 2);
  assert.equal(closed(), 0);
});

for (const type of FIRST_SKILL.stays) {
  void test(`a ${type} in the tree keeps it open`, async (): Promise<void> => {
    const { first, panel, wait, closed } = bench(true);
    first.chosen('ghost_wave');
    await wait(FIRST_SKILL.restMs / 2);
    panel.dispatchEvent(new Event(type));
    await wait(FIRST_SKILL.restMs * 2);
    assert.equal(closed(), 0);
  });
}

void test('a tree the player closed himself is not closed a second time', async (): Promise<void> => {
  const { first, wait, closed } = bench(true);
  first.chosen('ghost_wave');
  first.stay();
  await wait(FIRST_SKILL.restMs * 2);
  assert.equal(closed(), 0);
});
