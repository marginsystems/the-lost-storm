import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Answer, FetchFn } from './api.ts';
import type { OnlineList } from './online-api.ts';
import { createOnlineApi, ONLINE_LIMITS, onlineResultOf, privacyResultOf, readOnlineList } from './online-api.ts';

function answer(status: number, body: unknown): Answer {
  return { status, retryAfter: null, body };
}

const MISSING: unknown = { error: { code: 'not_found', message: 'not_found' } };

void test('the online list is read row by row and anything unreadable is left out', (): void => {
  const list: OnlineList | null = readOnlineList({
    players: [
      { name: 'Ada', level: 12, zone: 'hideout', friend: true, you: false },
      { name: 'Bo', level: 3, zone: 7 },
      { name: '', level: 3, zone: null },
      { name: 'Cy', level: 0, zone: null },
      { name: 'x'.repeat(ONLINE_LIMITS.nameChars + 1), level: 3, zone: null },
      'Dee',
    ],
    more: -2,
    visitors: 4,
  });
  assert.deepEqual(list, {
    players: [
      { name: 'Ada', level: 12, zone: 'hideout', friend: true, you: false },
      { name: 'Bo', level: 3, zone: null, friend: false, you: false },
    ],
    more: 0,
    visitors: 4,
  });
  assert.equal(readOnlineList({ players: 'Ada' }), null);
  assert.equal(readOnlineList(null), null);
});

void test('a missing route means an old server, anything else unreadable is a failure', (): void => {
  assert.deepEqual(onlineResultOf(answer(404, MISSING)), { kind: 'unsupported' });
  assert.deepEqual(onlineResultOf(answer(500, { players: [] })), { kind: 'failed' });
  assert.deepEqual(onlineResultOf(null), { kind: 'failed' });
  assert.deepEqual(onlineResultOf(answer(200, { players: [] })), { kind: 'ok', list: { players: [], more: 0, visitors: 0 } });
  assert.deepEqual(privacyResultOf(answer(404, MISSING)), { kind: 'unsupported' });
  assert.deepEqual(privacyResultOf(answer(200, { appearOffline: 'yes' })), { kind: 'failed' });
  assert.deepEqual(privacyResultOf(answer(200, { appearOffline: true })), { kind: 'ok', appearOffline: true });
  assert.deepEqual(privacyResultOf(null), { kind: 'failed' });
});

void test('the privacy setting is put with the token, and a dead network is a failure', async (): Promise<void> => {
  const seen: { readonly url: string; readonly init: RequestInit }[] = [];
  const fetchFn: FetchFn = (url: string, init: RequestInit): Promise<Response> => {
    seen.push({ url, init });
    return Promise.resolve(Response.json({ appearOffline: true }));
  };
  const signal: AbortSignal = new AbortController().signal;
  assert.deepEqual(await createOnlineApi('http://localhost:8787', fetchFn).appearOffline('tok', true, signal), { kind: 'ok', appearOffline: true });
  assert.deepEqual(seen.map((call): readonly unknown[] => [call.url, call.init.method, call.init.body, call.init.headers]), [['http://localhost:8787/v1/privacy', 'PUT', JSON.stringify({ appearOffline: true }), { Authorization: 'Bearer tok', 'Content-Type': 'application/json' }]]);
  const down = createOnlineApi('http://localhost:8787', (): Promise<Response> => Promise.reject(new Error('offline')));
  assert.deepEqual(await down.online('tok', signal), { kind: 'failed' });
});
