import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, makeSave } from '../../test/backend-support.ts';
import { createApi } from './api.ts';
import type { WriteResult } from './api.ts';
import { createRequestTimes } from './request-times.ts';

const SAVE = makeSave(2, 40);
const ID: string = 'itm_' + 'a'.repeat(22);
const RECEIPT = { receipt: true, revision: 3, updatedAt: '2026-12-20T14:00:00Z', epoch: 3, folded: [], stripped: [ID], unverified: [], stashRevision: 2 };

function write(body: unknown, status: number = 200): Promise<WriteResult> {
  const client = createApi('http://localhost:8787', (_url: string, init: RequestInit): Promise<Response> => {
    assert.ok(typeof init.body === 'string' && init.body.includes('"receipt":true'));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }, content);
  return client.writeSave('token', SAVE, 2, 3, AbortSignal.timeout(5000), { id: 'a'.repeat(32), claim: false }, 1);
}

void test('stamped writes handle receipts, legacy full saves and full conflicts', async (): Promise<void> => {
  assert.deepEqual(await write(RECEIPT), { kind: 'ok', copy: { revision: 3, updatedAt: RECEIPT.updatedAt, epoch: 3 }, fold: { folded: [], stripped: [ID], unverified: [] }, stashRevision: 2 });
  const full = { save: SAVE, revision: 3, updatedAt: RECEIPT.updatedAt, epoch: 3 };
  assert.equal((await write(full)).kind, 'ok');
  assert.equal((await write({ current: full }, 409)).kind, 'conflict');
  const invalid = [{ receipt: false }, { revision: 2 }, { epoch: 1 }, { updatedAt: 'invalid' }, { folded: [{}] }, { stripped: [42] }, { stashRevision: null }];
  const results = await Promise.all(invalid.map((change): Promise<WriteResult> => write({ ...RECEIPT, ...change })));
  assert.ok(results.every((result: WriteResult): boolean => result.kind === 'refused'));
});

void test('paired timing uses only responses with a valid game duration', async (): Promise<void> => {
  let now: number = 0;
  const meter = createRequestTimes((): number => now, (): string => 'page');
  const request = (header: string, ms: number, status: number = 200): Promise<unknown> => meter.request('mint', (_url: string, init: RequestInit): Promise<Response> => {
    assert.equal(init.priority, 'high');
    now += ms;
    return Promise.resolve(new Response('{}', { status, headers: { 'Server-Timing': header } }));
  }, '', {});
  await request('edge;dur=9, game;dur=10', 200);
  await request('game;dur=20, edge;dur=5', 300);
  await request('game;dur=8000', 500);
  await request('game;dur=oops', 600);
  await request('game;dur=22', 400, 409);
  await request('game;dur=50', 400, 503);
  assert.deepEqual(meter.drain(1)[0]?.fields, { operation: 'mint', count: 6, failed: 2, mean_ms: 400, max_ms: 600, server_count: 2, server_ms: 15, paired_ms: 250 });
});
