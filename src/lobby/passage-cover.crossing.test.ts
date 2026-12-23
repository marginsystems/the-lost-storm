import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers, settle } from '../../test/backend-support.ts';
import type { GatePass } from '../title-gate.ts';
import type { Veil } from '../transition.ts';
import { misted, startCrossing } from './passage-cover.ts';
import type { Crossing } from './passage-cover.ts';

function unset(): void {
  assert.fail('the gate is not crossing yet');
}

void test('the world is prepared while the mist still closes, and is shown only once it is full', async (): Promise<void> => {
  const did: string[] = [];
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
  const shown: Promise<void> = misted({ pass, passed, veil, colour: null, share: (): number => 0, timers: createFakeTimers(createFakeClock()).timers }).during(Promise.resolve()).then((): void => void did.push('shown'));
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
