import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupporterWallPayload } from '../backend/supporter-api.ts';
import { carvedNames, createPatronRoll, PATRON_ROLL, patronRollFrom } from './patron-roll.ts';
import type { PatronRoll } from './patron-roll.ts';

const settled = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

const DOWN: SupporterWallPayload = { supporters: [], totalSupporters: 0, live: false };

function wall(...names: readonly string[]): SupporterWallPayload {
  return { supporters: names.map((displayName: string) => ({ displayName, tier: 'warden', avatarSeed: 'a', since: '2026-12-22' })), totalSupporters: names.length, live: true };
}

void test('every supporter tier is cut into the stone in tier order', (): void => {
  assert.deepEqual(
    carvedNames([
      { displayName: 'Moss', tier: 'wayfarer', avatarSeed: 'a', since: '2026-12-22' },
      { displayName: 'Ash', tier: 'stormkeeper', avatarSeed: 'a', since: '2026-12-22' },
      { displayName: 'Wren', tier: 'warden', avatarSeed: 'a', since: '2026-12-22' },
    ]),
    ['Wren', 'Ash', 'Moss'],
  );
});

void test('the stone is read once a minute at most, and a failed read keeps the names it had', async (): Promise<void> => {
  const answers: SupporterWallPayload[] = [wall('Wren'), DOWN, wall('Wren', 'Ash')];
  let asked: number = 0;
  const roll: PatronRoll = createPatronRoll({
    wall: async (): Promise<SupporterWallPayload> => {
      const answer: SupporterWallPayload = answers[asked] ?? DOWN;
      asked += 1;
      return Promise.resolve(answer);
    },
  });
  assert.deepEqual(roll.state(), { kind: 'reading' });
  roll.read(0);
  roll.read(10);
  await settled();
  assert.equal(asked, 1);
  assert.deepEqual(roll.state(), { kind: 'names', entries: [{ displayName: 'Wren', tier: 'warden' }] });
  roll.read(PATRON_ROLL.freshMs);
  await settled();
  assert.deepEqual(roll.state(), { kind: 'names', entries: [{ displayName: 'Wren', tier: 'warden' }] });
  roll.read(PATRON_ROLL.freshMs * 2);
  await settled();
  assert.deepEqual(roll.state(), {
    kind: 'names',
    entries: [
      { displayName: 'Wren', tier: 'warden' },
      { displayName: 'Ash', tier: 'warden' },
    ],
  });
});

void test('a stone that was never read says so', async (): Promise<void> => {
  const roll: PatronRoll = createPatronRoll({ wall: async (): Promise<SupporterWallPayload> => Promise.resolve(DOWN) });
  roll.read(0);
  await settled();
  assert.deepEqual(roll.state(), { kind: 'unreachable' });
});

void test('without a server there is no roll and no request', (): void => {
  assert.equal(patronRollFrom(undefined), null);
  assert.notEqual(patronRollFrom('http://localhost:8787'), null);
});
