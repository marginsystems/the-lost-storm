import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import type { GatePass } from '../title-gate.ts';
import type { Veil } from '../transition.ts';
import { misted, PASSAGE_COVER, startCrossing, veiled } from './passage-cover.ts';
import type { Crossing, PassageCover } from './passage-cover.ts';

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
  await timers.advance(PASSAGE_COVER.patienceMs - 100);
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
  await timers.advance(PASSAGE_COVER.patienceMs + 1);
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

void test('the world is prepared while the mist still closes, and is shown only once it is full', async (): Promise<void> => {
  const { timers, did, work, finish } = rig();
  let near: () => void = unset;
  let full: () => void = unset;
  const pass: GatePass = {
    drawn: true,
    opened: Promise.resolve(),
    cross: (closing: () => void): Promise<void> => {
      near = closing;
      return new Promise<void>((resolve: () => void): void => {
        full = resolve;
      });
    },
    clear: (): Promise<void> => Promise.resolve(),
  };
  const started: Promise<Crossing> = startCrossing(pass).then((crossing: Crossing): Crossing => {
    did.push('preparing');
    return crossing;
  });
  await settle();
  assert.equal(did.length, 0);
  near();
  const { passed } = await started;
  assert.deepEqual(did, ['preparing']);
  const veil: Veil = { cover: (): Promise<void> => Promise.resolve(void did.push('storm')), progress: (): void => undefined, lift: (): Promise<void> => Promise.resolve() };
  const shown: Promise<void> = misted({ pass, passed, veil, colour: null, share: (): number => 0, timers: timers.timers }).during(work).then((): void => void did.push('shown'));
  finish();
  await settle();
  assert.deepEqual(did, ['preparing']);
  full();
  await shown;
  assert.deepEqual(did, ['preparing', 'shown']);
});

void test('a gate that never says it is nearly closed, or is not drawn, still lets the player in', async (): Promise<void> => {
  const late: GatePass = { drawn: true, opened: Promise.resolve(), cross: (): Promise<void> => Promise.resolve(), clear: (): Promise<void> => Promise.resolve() };
  await (await startCrossing(late)).passed;
  await (await startCrossing(undefined)).passed;
});
