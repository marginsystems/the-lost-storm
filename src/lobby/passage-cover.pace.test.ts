import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import type { GatePass } from '../title-gate.ts';
import type { Veil } from '../transition.ts';
import { misted, PASSAGE_COVER } from './passage-cover.ts';

interface Crossed {
  readonly did: string[];
  readonly timers: FakeTimers;
  readonly finish: () => void;
}

const PASS: GatePass = { drawn: true, opened: Promise.resolve(), cross: (): Promise<void> => Promise.resolve(), clear: (): Promise<void> => Promise.resolve() };

function unset(): void {
  assert.fail('no work yet');
}

async function crossed(share: number): Promise<Crossed> {
  const did: string[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const veil: Veil = { cover: (): Promise<void> => Promise.resolve(void did.push('storm')), progress: (): void => undefined, lift: (): Promise<void> => Promise.resolve() };
  let finish: () => void = unset;
  const work: Promise<void> = new Promise<void>((resolve: () => void): void => {
    finish = resolve;
  });
  void misted({ pass: PASS, passed: Promise.resolve(), veil, colour: null, share: (): number => share, timers: timers.timers })
    .during(work)
    .then((): void => void did.push('ready'));
  await settle();
  return { did, timers, finish: (): void => finish() };
}

void test('a load that has hardly begun when the mist is full brings the storm in at the first glance', async (): Promise<void> => {
  const { did, timers } = await crossed(0);
  await timers.advance(PASSAGE_COVER.glanceMs);
  assert.deepEqual(did, ['storm']);
});

void test('a load on pace to end inside the mist is given the whole wait', async (): Promise<void> => {
  const { did, timers, finish } = await crossed(PASSAGE_COVER.glanceMs / PASSAGE_COVER.patienceMs);
  await timers.advance(PASSAGE_COVER.glanceMs);
  await timers.advance(PASSAGE_COVER.patienceMs - PASSAGE_COVER.glanceMs - 1);
  assert.deepEqual(did, []);
  finish();
  await settle();
  assert.deepEqual(did, ['ready']);
  assert.equal(timers.pending(), 0);
});

void test('a load that ends before the first glance never meets the storm', async (): Promise<void> => {
  const { did, timers, finish } = await crossed(0);
  finish();
  await settle();
  assert.deepEqual(did, ['ready']);
  assert.equal(timers.pending(), 0);
});
