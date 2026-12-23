import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import type { GatePass } from '../title-gate.ts';
import type { Veil } from '../transition.ts';
import { misted, PASSAGE_COVER, veiled } from './passage-cover.ts';
import type { PassageCover } from './passage-cover.ts';

interface Rig {
  readonly did: string[];
  readonly timers: FakeTimers;
  readonly mist: PassageCover;
  readonly plain: PassageCover;
  readonly work: Promise<void>;
  readonly finish: () => void;
}

function unset(): void {
  assert.fail('no work yet');
}

function rig(): Rig {
  const did: string[] = [];
  const timers: FakeTimers = createFakeTimers(createFakeClock());
  const note = (what: string): Promise<void> => Promise.resolve(void did.push(what));
  const veil: Veil = { cover: (colour: string | null): Promise<void> => note(`storm ${colour ?? 'dark'}`), progress: (share: number): void => void did.push(`share ${share}`), lift: (): Promise<void> => note('storm parts') };
  const pass: GatePass = { drawn: true, opened: Promise.resolve(), cross: (): Promise<void> => Promise.resolve(), clear: (): Promise<void> => note('mist thins') };
  let finish: () => void = unset;
  const work: Promise<void> = new Promise<void>((resolve: () => void): void => {
    finish = resolve;
  });
  return {
    did,
    timers,
    mist: misted({ pass, passed: Promise.resolve(), veil, colour: '#102030', share: (): number => 0.4, timers: timers.timers }),
    plain: veiled(veil, '#102030'),
    work,
    finish: (): void => finish(),
  };
}

void test('a short wait past the gate stays in its mist, which then thins over the world', async (): Promise<void> => {
  const { mist, work, finish, timers, did } = rig();
  await mist.close();
  const waited: Promise<void> = mist.during(work);
  await settle();
  await timers.advance(PASSAGE_COVER.glanceMs);
  await timers.advance(PASSAGE_COVER.patienceMs - PASSAGE_COVER.glanceMs - 100);
  finish();
  await waited;
  await mist.lift();
  assert.deepEqual(did, ['mist thins']);
  assert.equal(timers.pending(), 0);
});

void test('a long wait past the gate brings the storm in, at the share the load has reached, and both part together', async (): Promise<void> => {
  const { mist, work, finish, timers, did } = rig();
  const waited: Promise<void> = mist.during(work);
  await settle();
  await timers.advance(PASSAGE_COVER.glanceMs);
  await timers.advance(PASSAGE_COVER.patienceMs - PASSAGE_COVER.glanceMs);
  await settle();
  assert.deepEqual(did, ['storm #102030', 'share 0.4']);
  finish();
  await waited;
  await mist.lift();
  assert.deepEqual(did.slice(2), ['mist thins', 'storm parts']);
});

void test('without a drawn gate the storm covers from the start', async (): Promise<void> => {
  const { plain, work, finish, did } = rig();
  await plain.close();
  finish();
  await plain.during(work);
  await plain.lift();
  assert.deepEqual(did, ['storm #102030', 'storm parts']);
});
