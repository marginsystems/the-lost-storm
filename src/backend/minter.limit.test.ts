import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeServer, createFakeTimers, createMemoryStore, settle } from '../../test/backend-support.ts';
import type { FakeClock, FakeServer, FakeTimers } from '../../test/backend-support.ts';
import { FAKE_TICKETS } from '../../test/fake-ledger.ts';
import { worldIn } from '../../test/support.ts';
import type { World } from '../../sim/world/types.ts';
import type { FetchFn } from './api.ts';
import type { KeyValueStore } from './backend.ts';
import { createLedgerApi, LEDGER_API } from './ledger-api.ts';
import { createMinter, MINTER } from './minter.ts';
import type { Minter } from './minter.ts';
import { serializeSyncRecord, SYNC_KEY } from './sync-record.ts';

const SERVER: string = 'http://localhost:8787';
const STEP_MS: number = 1000;

type TicketMode = 'limit' | 'down' | 'open';

interface Rig {
  readonly clock: FakeClock;
  readonly minter: Minter;
  readonly world: World;
  readonly answer: { mode: TicketMode };
  readonly asked: { count: number };
}

function answerTickets(mode: TicketMode, fake: FakeServer, url: string, init: RequestInit): Promise<Response> {
  if (mode === 'open') return fake.fetch(url, init);
  if (mode === 'down') return Promise.resolve(new Response('{}', { status: 503 }));
  return Promise.resolve(new Response(JSON.stringify({ error: { code: LEDGER_API.ticketLimitCode, message: 'No more loot tickets this hour.' } }), { status: 429 }));
}

async function rig(mode: TicketMode): Promise<Rig> {
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const fake: FakeServer = createFakeServer(clock);
  const store: KeyValueStore = createMemoryStore();
  await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
  store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
  const answer: { mode: TicketMode } = { mode };
  const asked: { count: number } = { count: 0 };
  const fetch: FetchFn = (url: string, init: RequestInit): Promise<Response> => {
    if (!url.endsWith(LEDGER_API.ticketsPath)) return fake.fetch(url, init);
    asked.count += 1;
    return answerTickets(answer.mode, fake, url, init);
  };
  const minter: Minter = createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fetch, content), clock: clock.read, timers: timers.timers });
  const world: World = worldIn(content, content.world.start, 3);
  world.ledger.waiting = [];
  return { clock, minter, world, answer, asked };
}

async function pumpFor(made: Rig, ms: number): Promise<void> {
  if (ms <= 0) return;
  made.minter.pump(made.world);
  await settle();
  await settle();
  made.clock.now += STEP_MS;
  await pumpFor(made, ms - STEP_MS);
}

void test('a client refused for the hour waits the long gap before asking for tickets again, then fills its hand', async (): Promise<void> => {
  const made: Rig = await rig('limit');
  await pumpFor(made, STEP_MS);
  assert.equal(made.asked.count, 1);
  await pumpFor(made, MINTER.limitGapMs - 2 * STEP_MS);
  assert.equal(made.asked.count, 1);
  made.answer.mode = 'open';
  await pumpFor(made, 2 * STEP_MS);
  assert.equal(made.asked.count, 2);
  made.minter.pump(made.world);
  assert.equal(made.world.ledger.tickets.length, FAKE_TICKETS.outstanding);
});

void test('a client that keeps being refused for the hour asks once per long gap, not every refill gap', async (): Promise<void> => {
  const made: Rig = await rig('limit');
  await pumpFor(made, 3 * MINTER.limitGapMs);
  assert.equal(made.asked.count, 3);
  assert.equal(made.world.ledger.tickets.length, 0);
});

void test('an ordinary failed ticket answer still retries after the short refill gap', async (): Promise<void> => {
  const made: Rig = await rig('down');
  await pumpFor(made, MINTER.refillGapMs + STEP_MS);
  assert.equal(made.asked.count, 2);
});

void test('forgetting the character drops the long gap so the next one asks at once', async (): Promise<void> => {
  const made: Rig = await rig('limit');
  await pumpFor(made, STEP_MS);
  assert.equal(made.asked.count, 1);
  made.minter.forget();
  made.answer.mode = 'open';
  await pumpFor(made, STEP_MS);
  assert.equal(made.asked.count, 2);
});
