import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, settle } from '../../test/backend-support.ts';
import type { FakeClock } from '../../test/backend-support.ts';
import { createPlaceSeeker, PLACE_SEEKER, placeWaitMs } from './place-seeker.ts';
import type { PlaceSeeker } from './place-seeker.ts';

interface Bench {
  readonly seeker: PlaceSeeker;
  readonly clock: FakeClock;
  readonly found: string[];
  asked: number;
  held: string | null;
  answer: () => Promise<string | null>;
}

function createBench(): Bench {
  const clock: FakeClock = createFakeClock();
  const found: string[] = [];
  const bench: Bench = {
    clock,
    found,
    asked: 0,
    held: 'session.old',
    answer: (): Promise<string | null> => Promise.resolve('session.new'),
    seeker: createPlaceSeeker({
      clock: clock.read,
      held: (): string | null => bench.held,
      found: (token: string): void => {
        found.push(token);
      },
      seat: (): Promise<string | null> => {
        bench.asked += 1;
        return bench.answer();
      },
    }),
  };
  return bench;
}

void test('only a save for a character the server does not have asks for a place', async (): Promise<void> => {
  const bench: Bench = createBench();
  bench.seeker.refused(422);
  bench.seeker.refused(409);
  await settle();
  assert.equal(bench.asked, 0);
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  await settle();
  assert.deepEqual(bench.found, ['session.new']);
});

void test('it asks once at a time, and waits longer after every miss', async (): Promise<void> => {
  const bench: Bench = createBench();
  bench.answer = (): Promise<string | null> => Promise.resolve('session.old');
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  await settle();
  assert.equal(bench.asked, 1);
  bench.clock.now += PLACE_SEEKER.firstWaitMs - 1;
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  await settle();
  assert.equal(bench.asked, 1);
  bench.clock.now += 1;
  bench.answer = (): Promise<string | null> => Promise.reject(new Error('no answer'));
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  await settle();
  assert.equal(bench.asked, 2);
  bench.clock.now += PLACE_SEEKER.firstWaitMs;
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  await settle();
  assert.equal(bench.asked, 2);
  assert.deepEqual(bench.found, []);
});

void test('the wait doubles up to its limit', (): void => {
  assert.equal(placeWaitMs(1), PLACE_SEEKER.firstWaitMs);
  assert.equal(placeWaitMs(2), PLACE_SEEKER.firstWaitMs * 2);
  assert.equal(placeWaitMs(20), PLACE_SEEKER.mostWaitMs);
});

void test('an answer that comes after the player took another character is dropped', async (): Promise<void> => {
  const bench: Bench = createBench();
  bench.seeker.refused(PLACE_SEEKER.missingStatus);
  bench.held = 'session.other';
  await settle();
  assert.deepEqual(bench.found, []);
});
