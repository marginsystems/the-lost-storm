import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content } from '../../test/backend-support.ts';
import { createApi, readProviders } from './api.ts';
import type { Api } from './api.ts';

const URL_A: string = 'http://localhost:8787';
const SIGNAL: AbortSignal = new AbortController().signal;

function answering(status: number, body: unknown, seen: string[]): Api {
  return createApi(URL_A, (url: string): Promise<Response> => {
    seen.push(url);
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  }, content);
}

void test('a server offers sign out everywhere only when it says so', (): void => {
  assert.deepEqual(readProviders({ google: null, signOutEverywhere: true }), { googleClientId: null, emailSiteKey: null, signOutEverywhere: true });
  assert.deepEqual(readProviders({ google: null, signOutEverywhere: 'yes' }), { googleClientId: null, emailSiteKey: null, signOutEverywhere: false });
});

void test('sign out everywhere posts once and reads the fresh token', async (): Promise<void> => {
  const seen: string[] = [];
  assert.deepEqual(await answering(200, { token: 'fresh' }, seen).signOutEverywhere('old', SIGNAL), { kind: 'ok', token: 'fresh' });
  assert.deepEqual(seen, [`${URL_A}/v1/signout/everywhere`]);
});

void test('a token the account signed out is told apart from an unknown one', async (): Promise<void> => {
  const signedOut = await answering(401, { error: { code: 'signed_out', message: 'x' } }, []).signOutEverywhere('old', SIGNAL);
  const unknown = await answering(401, { error: { code: 'unauthorized', message: 'x' } }, []).signOutEverywhere('old', SIGNAL);
  assert.deepEqual([signedOut.kind, unknown.kind], ['signed-out', 'unauthorized']);
});
