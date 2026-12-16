import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryStore } from '../../test/backend-support.ts';
import type { DeviceApi, DeviceCode, DevicePollAnswer, DeviceStartAnswer } from './device-api.ts';
import { createDeviceSignIn } from './device-sign-in.ts';
import type { DeviceSignIn } from './device-sign-in.ts';
import { parseSyncRecord, serializeSyncRecord, SYNC_KEY } from './sync-record.ts';
import type { SyncRecord } from './sync-record.ts';

const SERVER: string = 'https://api.example.test';
const SECRET: string = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const GUEST: SyncRecord = { serverUrl: SERVER, accountId: 'guest-1', token: 'guest-token', revision: 4, updatedAt: '2026-12-01T00:00:00.000Z', savedAt: '2026-12-01T00:00:00.000Z', pending: true, overwriteCloud: false };
const CODE: DeviceCode = { code: 'K7QM-3XPD', secret: SECRET, expiresInMs: 600_000, intervalMs: 2000 };
const STARTED: DeviceStartAnswer = { kind: 'ok', device: CODE };
const APPROVED: DevicePollAnswer = { kind: 'approved', session: { accountId: 'ada', token: 'ada-session', outcome: 'existing', name: 'Ada' } };

interface Bench {
  readonly device: DeviceSignIn;
  readonly store: ReturnType<typeof createMemoryStore>;
  readonly tokens: string[];
}

function bench(polls: readonly DevicePollAnswer[], started: DeviceStartAnswer = STARTED, record: SyncRecord | null = GUEST, onPoll: () => void = (): void => undefined): Bench {
  const store = createMemoryStore();
  if (record !== null) store.write(SYNC_KEY, serializeSyncRecord(record));
  const tokens: string[] = [];
  let next: number = 0;
  const api: DeviceApi = {
    start: (token: string): Promise<DeviceStartAnswer> => {
      tokens.push(token);
      return Promise.resolve(started);
    },
    approve: (): Promise<'failed'> => Promise.resolve('failed'),
    poll: (token: string): Promise<DevicePollAnswer> => {
      tokens.push(token);
      onPoll();
      const answer: DevicePollAnswer = polls[next] ?? { kind: 'pending' };
      next += 1;
      return Promise.resolve(answer);
    },
  };
  return { device: createDeviceSignIn({ serverUrl: SERVER, api, store }), store, tokens };
}

void test('start asks with the app own token and hands back the code', async (): Promise<void> => {
  const { device, tokens }: Bench = bench([]);
  assert.deepEqual(await device.start(), { kind: 'started', device: CODE });
  assert.deepEqual(tokens, ['guest-token']);
});

void test('without a cloud record or against a server without the flow there is nothing to start', async (): Promise<void> => {
  assert.deepEqual(await bench([], STARTED, null).device.start(), { kind: 'unavailable' });
  assert.deepEqual(await bench([], { kind: 'unavailable' }).device.start(), { kind: 'unavailable' });
});

void test('a pending or unreachable poll keeps waiting, and expiry ends it', async (): Promise<void> => {
  const { device }: Bench = bench([{ kind: 'pending' }, { kind: 'retry' }, { kind: 'expired' }]);
  assert.deepEqual(await device.claim(SECRET), { kind: 'pending' });
  assert.deepEqual(await device.claim(SECRET), { kind: 'pending' });
  assert.deepEqual(await device.claim(SECRET), { kind: 'expired' });
});

void test('an approval stores the session of the browser account, keeping unsynced progress pending, and reloads', async (): Promise<void> => {
  const { device, store }: Bench = bench([APPROVED]);
  assert.deepEqual(await device.claim(SECRET), { kind: 'reload' });
  const stored: SyncRecord | null = parseSyncRecord(store.read(SYNC_KEY), SERVER);
  assert.deepEqual(stored, { serverUrl: SERVER, accountId: 'ada', token: 'ada-session', revision: 0, updatedAt: null, savedAt: GUEST.savedAt, pending: true, overwriteCloud: false });
});

void test('an approval that arrives after the record changed under it is not stored', async (): Promise<void> => {
  const holder: { store: ReturnType<typeof createMemoryStore> | null } = { store: null };
  const { device, store }: Bench = bench([APPROVED], STARTED, GUEST, (): void => {
    holder.store?.write(SYNC_KEY, serializeSyncRecord({ ...GUEST, token: 'someone-else' }));
  });
  holder.store = store;
  assert.deepEqual(await device.claim(SECRET), { kind: 'failed' });
  assert.equal(parseSyncRecord(store.read(SYNC_KEY), SERVER)?.token, 'someone-else');
});

void test('a store that refuses the write fails the sign-in instead of reloading into the old account', async (): Promise<void> => {
  const { device, store }: Bench = bench([APPROVED]);
  store.failWrites = true;
  assert.deepEqual(await device.claim(SECRET), { kind: 'failed' });
});
