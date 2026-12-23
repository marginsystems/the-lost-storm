import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RespawnChoice } from '../../sim/world/types.ts';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeTimers } from '../../test/backend-support.ts';
import type { DeathLeaving } from './death-leaving.ts';
import { createDeathLeaving, DEATH_LEAVING } from './death-leaving.ts';

interface Bench {
  readonly fake: FakeTimers;
  readonly leaving: DeathLeaving;
  readonly sent: RespawnChoice[];
  readonly shown: (RespawnChoice | null)[];
}

function bench(): Bench {
  const fake: FakeTimers = createFakeTimers(createFakeClock());
  const sent: RespawnChoice[] = [];
  const shown: (RespawnChoice | null)[] = [];
  const leaving: DeathLeaving = createDeathLeaving({
    timers: fake.timers,
    send: (choice: RespawnChoice): void => void sent.push(choice),
    show: (chosen: RespawnChoice | null): void => void shown.push(chosen),
  });
  return { fake, leaving, sent, shown };
}

void test('the choice answers at once and the world changes only behind the closed screen', async (): Promise<void> => {
  const { fake, leaving, sent, shown } = bench();
  leaving.choose('checkpoint');
  assert.deepEqual(shown, ['checkpoint']);
  assert.deepEqual(sent, []);
  await fake.advance(DEATH_LEAVING.closeMs - 1);
  assert.deepEqual(sent, []);
  await fake.advance(1);
  assert.deepEqual(sent, ['checkpoint']);
});

void test('a second press while the screen closes changes nothing', async (): Promise<void> => {
  const { fake, leaving, sent, shown } = bench();
  leaving.choose('checkpoint');
  leaving.choose('town');
  await fake.advance(DEATH_LEAVING.closeMs);
  assert.deepEqual(sent, ['checkpoint']);
  assert.deepEqual(shown, ['checkpoint']);
});

void test('once the hero stands the screen forgets the choice and waits for nothing', async (): Promise<void> => {
  const { fake, leaving, sent, shown } = bench();
  leaving.choose('checkpoint');
  await fake.advance(DEATH_LEAVING.closeMs);
  leaving.arrived();
  assert.equal(fake.pending(), 0);
  leaving.choose('town');
  await fake.advance(DEATH_LEAVING.closeMs);
  assert.deepEqual(sent, ['checkpoint', 'town']);
  assert.deepEqual(shown, ['checkpoint', 'town']);
});

void test('when nothing answers the words come back, so the player can choose again', async (): Promise<void> => {
  const { fake, leaving, sent, shown } = bench();
  leaving.choose('checkpoint');
  await fake.advance(DEATH_LEAVING.closeMs);
  await fake.advance(DEATH_LEAVING.patienceMs);
  assert.deepEqual(shown, ['checkpoint', null]);
  leaving.choose('checkpoint');
  await fake.advance(DEATH_LEAVING.closeMs);
  assert.deepEqual(sent, ['checkpoint', 'checkpoint']);
});
