import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FetchFn } from './api.ts';
import { createDeviceApi, normaliseTypedCode, readDeviceCode } from './device-api.ts';
import type { DeviceApi } from './device-api.ts';

interface Sent {
  readonly url: string;
  readonly body: string | null;
  readonly auth: string | null;
}

const SERVER: string = 'https://api.example.test';
const SIGNAL: AbortSignal = new AbortController().signal;
const SECRET: string = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';

function answering(status: number, body: unknown, sent: Sent[] = []): FetchFn {
  return (url: string, init: RequestInit): Promise<Response> => {
    const auth: string | null = new Headers(init.headers).get('Authorization');
    sent.push({ url, body: typeof init.body === 'string' ? init.body : null, auth });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
}

const offline: FetchFn = (): Promise<Response> => Promise.reject(new Error('offline'));

void test('a started code is read with its secret, lifetime and poll interval, clamped to sane bounds', (): void => {
  assert.deepEqual(readDeviceCode({ code: 'K7QM-3XPD', secret: SECRET, expiresInSeconds: 600, intervalSeconds: 2 }), { code: 'K7QM-3XPD', secret: SECRET, expiresInMs: 600_000, intervalMs: 2000 });
  assert.equal(readDeviceCode({ code: 'K7QM-3XPD', secret: SECRET, expiresInSeconds: 600, intervalSeconds: 0 })?.intervalMs, 1000);
  assert.equal(readDeviceCode({ code: 'K7QM-3XPD', secret: SECRET, expiresInSeconds: 600, intervalSeconds: 600 })?.intervalMs, 10_000);
  assert.equal(readDeviceCode({ code: 'K7QM-3XP0', secret: SECRET, expiresInSeconds: 600, intervalSeconds: 2 }), null);
  assert.equal(readDeviceCode({ code: 'K7QM-3XPD', secret: 'short', expiresInSeconds: 600, intervalSeconds: 2 }), null);
  assert.equal(readDeviceCode({ code: 'K7QM-3XPD', secret: SECRET, expiresInSeconds: 0, intervalSeconds: 2 }), null);
  assert.equal(readDeviceCode(null), null);
});

void test('a typed code is shown in its two groups whatever its case and spacing', (): void => {
  assert.equal(normaliseTypedCode('k7qm 3xpd'), 'K7QM-3XPD');
  assert.equal(normaliseTypedCode('K7QM-3XPD'), 'K7QM-3XPD');
  assert.equal(normaliseTypedCode('K7QM'), null);
  assert.equal(normaliseTypedCode('<script>'), null);
});

void test('start sends the app token and reads the code', async (): Promise<void> => {
  const sent: Sent[] = [];
  const api: DeviceApi = createDeviceApi(SERVER, answering(200, { code: 'K7QM-3XPD', secret: SECRET, expiresInSeconds: 600, intervalSeconds: 2 }, sent));
  assert.deepEqual(await api.start('app-token', SIGNAL), { kind: 'ok', device: { code: 'K7QM-3XPD', secret: SECRET, expiresInMs: 600_000, intervalMs: 2000 } });
  assert.deepEqual(sent, [{ url: `${SERVER}/v1/auth/device/start`, body: null, auth: 'Bearer app-token' }]);
  assert.deepEqual(await createDeviceApi(SERVER, answering(404, { error: { code: 'not_found' } })).start('app-token', SIGNAL), { kind: 'unavailable' });
  assert.deepEqual(await createDeviceApi(SERVER, offline).start('app-token', SIGNAL), { kind: 'unavailable' });
});

void test('approve says approved, expired, sign in first or failed', async (): Promise<void> => {
  const sent: Sent[] = [];
  assert.equal(await createDeviceApi(SERVER, answering(200, { approved: true }, sent)).approve('browser-token', 'K7QM-3XPD', SIGNAL), 'approved');
  assert.deepEqual(sent, [{ url: `${SERVER}/v1/auth/device/approve`, body: '{"code":"K7QM-3XPD"}', auth: 'Bearer browser-token' }]);
  assert.equal(await createDeviceApi(SERVER, answering(410, { error: { code: 'code_expired' } })).approve('t', 'K7QM-3XPD', SIGNAL), 'expired');
  assert.equal(await createDeviceApi(SERVER, answering(403, { error: { code: 'sign_in_first' } })).approve('t', 'K7QM-3XPD', SIGNAL), 'sign-in-first');
  assert.equal(await createDeviceApi(SERVER, answering(400, { error: { code: 'sign_in_first' } })).approve('t', 'K7QM-3XPD', SIGNAL), 'sign-in-first');
  assert.equal(await createDeviceApi(SERVER, answering(503, null)).approve('t', 'K7QM-3XPD', SIGNAL), 'failed');
  assert.equal(await createDeviceApi(SERVER, offline).approve('t', 'K7QM-3XPD', SIGNAL), 'failed');
});

void test('poll reads pending, a session once approved, and expiry; anything else is retried', async (): Promise<void> => {
  const session: unknown = { status: 'approved', accountId: 'acc-1', token: 'session-token', outcome: 'existing', name: 'Ada' };
  assert.deepEqual(await createDeviceApi(SERVER, answering(200, { status: 'pending' })).poll('t', SECRET, SIGNAL), { kind: 'pending' });
  assert.deepEqual(await createDeviceApi(SERVER, answering(200, session)).poll('t', SECRET, SIGNAL), { kind: 'approved', session: { accountId: 'acc-1', token: 'session-token', outcome: 'existing', name: 'Ada' } });
  assert.deepEqual(await createDeviceApi(SERVER, answering(410, { error: { code: 'code_expired' } })).poll('t', SECRET, SIGNAL), { kind: 'expired' });
  assert.deepEqual(await createDeviceApi(SERVER, answering(200, { status: 'approved' })).poll('t', SECRET, SIGNAL), { kind: 'retry' });
  assert.deepEqual(await createDeviceApi(SERVER, answering(502, null)).poll('t', SECRET, SIGNAL), { kind: 'retry' });
  assert.deepEqual(await createDeviceApi(SERVER, offline).poll('t', SECRET, SIGNAL), { kind: 'retry' });
});
