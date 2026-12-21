import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { KeyValueStore } from '../backend/backend.ts';
import { SAVE_KEY } from '../backend/local.ts';
import { serializeSyncRecord, SYNC_KEY } from '../backend/sync-record.ts';
import { createSiteAuth } from './site-auth.ts';

const SERVER: string = 'https://theloststorm.com';
const TOKEN: string = 'a'.repeat(43);
const OTHER_TOKEN: string = 'b'.repeat(43);

function memoryStore(initial: Record<string, string>): KeyValueStore {
  const data: Map<string, string> = new Map<string, string>(Object.entries(initial));
  return {
    read: (key: string): string | null => data.get(key) ?? null,
    write: (key: string, value: string): boolean => {
      data.set(key, value);
      return true;
    },
    remove: (key: string): void => {
      data.delete(key);
    },
  };
}

function record(token: string, pending: boolean): string {
  return serializeSyncRecord({ serverUrl: SERVER, accountId: 'acc-1', token, revision: 3, updatedAt: null, savedAt: null, pending, overwriteCloud: false });
}

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function serverFor(onRequest: (url: string) => void, meStatus: number, meCode: string = 'signed_out'): (url: string) => Promise<Response> {
  return (url: string): Promise<Response> => {
    onRequest(url);
    if (url.endsWith('/v1/auth/providers')) return Promise.resolve(jsonRes(200, { google: null, email: null }));
    if (url.endsWith('/v1/me')) return Promise.resolve(jsonRes(meStatus, meStatus === 200 ? { accountId: 'acc-1', kind: 'google', name: 'Ash', username: 'Ash' } : { error: { code: meCode } }));
    if (url.endsWith('/v1/characters')) return Promise.resolve(jsonRes(200, { characters: [], max: 6, default: 'acc-1', username: 'Ash' }));
    if (url.endsWith('/v1/signout')) return Promise.resolve(jsonRes(200, { signedOut: true }));
    if (url.endsWith('/v1/auth/email/verify')) return Promise.resolve(jsonRes(429, { error: { code: 'too_many_attempts' } }));
    return Promise.resolve(jsonRes(404, {}));
  };
}

void test('sign out of a synced account removes the record and the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 200));
  assert.equal(await auth.signOut(), 'ok');
  assert.equal(store.read(SYNC_KEY), null);
  assert.equal(store.read(SAVE_KEY), null);
});

void test('sign out with pending progress keeps the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, true), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 200));
  assert.equal(await auth.signOut(), 'unsynced');
  assert.equal(store.read(SAVE_KEY), 'save');
  assert.notEqual(store.read(SYNC_KEY), null);
});

void test('sign out keeps the save and its account when progress becomes pending during the request', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(
    SERVER,
    store,
    serverFor((url: string): void => {
      if (url.endsWith('/v1/signout')) store.write(SYNC_KEY, record(TOKEN, true));
    }, 200),
  );
  assert.equal(await auth.signOut(), 'unsynced');
  assert.equal(store.read(SYNC_KEY), record(TOKEN, true));
  assert.equal(store.read(SAVE_KEY), 'save');
});

void test('sign out with no sync record keeps the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 200));
  assert.equal(await auth.signOut(), 'ok');
  assert.equal(store.read(SAVE_KEY), 'save');
});

void test('a signed_out 401 with nothing pending removes the record and the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 401));
  const state = await auth.refresh();
  assert.equal(state.signedIn, false);
  assert.equal(store.read(SYNC_KEY), null);
  assert.equal(store.read(SAVE_KEY), null);
});

void test('a 401 that is not signed_out keeps the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 401, 'unauthorized'));
  await auth.refresh();
  assert.equal(store.read(SYNC_KEY), null);
  assert.equal(store.read(SAVE_KEY), 'save');
});

void test('a 401 with pending progress keeps the record and the save', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, true), [SAVE_KEY]: 'save' });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 401));
  await auth.refresh();
  assert.notEqual(store.read(SYNC_KEY), null);
  assert.equal(store.read(SAVE_KEY), 'save');
});

void test('a 401 for a token that was replaced meanwhile keeps the save and signs in with the new token', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false), [SAVE_KEY]: 'save' });
  let asked: number = 0;
  const expired = serverFor((): void => {
    store.write(SYNC_KEY, record(OTHER_TOKEN, false));
  }, 401);
  const renewed = serverFor((): void => {}, 200);
  const auth = createSiteAuth(SERVER, store, (url: string): Promise<Response> => {
    if (!url.endsWith('/v1/me')) return renewed(url);
    asked += 1;
    return asked === 1 ? expired(url) : renewed(url);
  });
  const state = await auth.refresh();
  assert.equal(asked, 2);
  assert.equal(state.signedIn, true);
  assert.equal(state.token, OTHER_TOKEN);
  assert.equal(store.read(SAVE_KEY), 'save');
});

void test('verifying an email with too many attempts reports locked', async (): Promise<void> => {
  const store: KeyValueStore = memoryStore({ [SYNC_KEY]: record(TOKEN, false) });
  const auth = createSiteAuth(SERVER, store, serverFor((): void => {}, 200));
  const result = await auth.verifyEmail('a@b.co', '123456');
  assert.equal(result.kind, 'locked');
});
