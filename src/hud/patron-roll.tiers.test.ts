import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import type { SupporterWallEntry, SupporterWallPayload } from '../backend/supporter-api.ts';
import { carvedEntries, createPatronRoll, PATRON_ROLL } from './patron-roll.ts';
import type { PatronRoll } from './patron-roll.ts';

const settled = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

function wallEntry(displayName: string, tier: SupporterTier): SupporterWallEntry {
  return { displayName, tier, avatarSeed: 'seed', since: '2026-12-24' };
}

void test('carvedEntries orders tiers warden, stormkeeper, wayfarer and keeps server arrival order inside each tier', (): void => {
  const input: readonly SupporterWallEntry[] = [
    wallEntry('Fern', 'wayfarer'),
    wallEntry('StormOne', 'stormkeeper'),
    wallEntry('GiltOne', 'warden'),
    wallEntry('Moss', 'wayfarer'),
    wallEntry('GiltTwo', 'warden'),
    wallEntry('StormTwo', 'stormkeeper'),
  ];
  assert.deepEqual(carvedEntries(input), [
    { displayName: 'GiltOne', tier: 'warden' },
    { displayName: 'GiltTwo', tier: 'warden' },
    { displayName: 'StormOne', tier: 'stormkeeper' },
    { displayName: 'StormTwo', tier: 'stormkeeper' },
    { displayName: 'Fern', tier: 'wayfarer' },
    { displayName: 'Moss', tier: 'wayfarer' },
  ]);
});

void test('patron roll notifies subscribers when reads settle and stops notifying after unsubscribe', async (): Promise<void> => {
  const responses: SupporterWallPayload[] = [
    { supporters: [wallEntry('Moss', 'wayfarer'), wallEntry('Wren', 'warden')], totalSupporters: 2, live: true },
    { supporters: [wallEntry('Ash', 'stormkeeper')], totalSupporters: 1, live: true },
  ];
  let index: number = 0;
  const roll: PatronRoll = createPatronRoll({
    wall: (): Promise<SupporterWallPayload> => {
      const next: SupporterWallPayload = responses[index] ?? { supporters: [], totalSupporters: 0, live: false };
      index += 1;
      return Promise.resolve(next);
    },
  });
  let updates: number = 0;
  const stop: () => void = roll.subscribe((): void => {
    updates += 1;
  });
  roll.read(0);
  await settled();
  assert.equal(updates, 1);
  assert.deepEqual(roll.state(), {
    kind: 'names',
    entries: [
      { displayName: 'Wren', tier: 'warden' },
      { displayName: 'Moss', tier: 'wayfarer' },
    ],
  });
  stop();
  roll.read(PATRON_ROLL.freshMs);
  await settled();
  assert.equal(updates, 1);
  assert.deepEqual(roll.state(), {
    kind: 'names',
    entries: [{ displayName: 'Ash', tier: 'stormkeeper' }],
  });
});

void test('patron roll notifies subscribers when the initial read is unreachable', async (): Promise<void> => {
  const roll: PatronRoll = createPatronRoll({
    wall: (): Promise<SupporterWallPayload> => Promise.resolve({ supporters: [], totalSupporters: 0, live: false }),
  });
  let updates: number = 0;
  roll.subscribe((): void => {
    updates += 1;
  });
  roll.read(0);
  await settled();
  assert.equal(updates, 1);
  assert.deepEqual(roll.state(), { kind: 'unreachable' });
});
