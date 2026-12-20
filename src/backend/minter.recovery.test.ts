import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeServer, createFakeTimers, createMemoryStore, settle } from '../../test/backend-support.ts';
import type { FakeClock, FakeServer, FakeTimers } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import type { ItemSource } from '../../sim/world/ledger.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import type { KeyValueStore } from './backend.ts';
import { createLedgerApi, LEDGER_API } from './ledger-api.ts';
import { createMinter, MINTER, RECOVERY } from './minter.ts';
import type { Minter } from './minter.ts';
import { serializeSyncRecord, SYNC_KEY } from './sync-record.ts';

const SERVER: string = 'http://localhost:8787';
const STARTING_BASE: string = content.player.startingItems[0] ?? '';
const START: ItemSource = { kind: 'start', base: STARTING_BASE };

function world(): World {
  const made: World = worldIn(content, content.world.start, 3);
  made.ledger.waiting = [];
  return made;
}

for (const stop of ['forget', 'expire', 'exhaust']) {
  void test(`delayed mint attempts stop on ${stop}`, async (): Promise<void> => {
    const clock: FakeClock = createFakeClock();
    const timers: FakeTimers = createFakeTimers(clock);
    const fake: FakeServer = createFakeServer(clock);
    const store: KeyValueStore = createMemoryStore();
    await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
    store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
    let attempts: number = 0;
    const fetchFn = (url: string, init: RequestInit): Promise<Response> => {
      if (url.endsWith(LEDGER_API.mintPath)) attempts += 1;
      return fake.fetch(url, init);
    };
    const minter: Minter = createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fetchFn, content), clock: clock.read, timers: timers.timers });
    const held: World = world();
    minter.pump(held);
    await settle();
    await settle();
    minter.pump(held);
    const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'item');
    held.player.inventory[0] = item;
    fake.goDown();
    minter.pump(held);
    await settle();
    await timers.advance(MINTER.retryMs);
    await timers.advance(MINTER.retryMs * 2);
    if (stop === 'forget') minter.forget();
    if (stop === 'expire') clock.now += 1_000_000;
    const advance = async (index: number): Promise<void> => {
      const delay: number | undefined = RECOVERY.delaysMs[index];
      if (delay === undefined) return;
      clock.now += delay;
      minter.pump(held);
      await settle();
      await settle();
      await advance(index + 1);
    };
    await advance(0);
    fake.comeUp();
    clock.now += 120_000;
    minter.pump(held);
    await settle();
    await settle();
    assert.equal(fake.ledger.items.length, 0);
    assert.equal(attempts, MINTER.attempts + (stop === 'exhaust' ? RECOVERY.delaysMs.length : 0));
    assert.equal(timers.pending(), 0);
  });
}

for (const outcome of ['confirm', 'forget', 'expire']) {
  void test(`a reserved drop waits through repeated limits until ${outcome}`, async (): Promise<void> => {
    const clock: FakeClock = createFakeClock();
    const timers: FakeTimers = createFakeTimers(clock);
    const fake: FakeServer = createFakeServer(clock);
    const store: KeyValueStore = createMemoryStore();
    await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
    store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
    const requests: unknown[] = [];
    const fetchFn = async (url: string, init: RequestInit): Promise<Response> => {
      if (url.endsWith(LEDGER_API.mintPath)) {
        requests.push(init.body);
        if (requests.length === 1) return Response.json({ error: { code: 'rate_limited' }, retryAfterMs: 300_001 }, { status: 429 });
        if (requests.length === 2) return Response.json({ error: { code: 'rate_limited' } }, { status: 429, headers: { 'Retry-After': '4' } });
      }
      return fake.fetch(url, init);
    };
    const minter: Minter = createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fetchFn, content), clock: clock.read, timers: timers.timers });
    const held: World = world();
    minter.pump(held);
    await settle();
    await settle();
    minter.pump(held);
    const item: ItemInstance = must(makeItem(held, 1, STARTING_BASE, 'common', START), 'item');
    held.player.inventory[0] = item;
    const tick = async (elapsed: number): Promise<void> => {
      clock.now += elapsed;
      minter.pump(held);
      if (outcome === 'confirm') assert.equal(minter.unverified(held, item), false);
      await settle();
      await settle();
    };
    await tick(0);
    await tick(300_000);
    assert.equal(requests.length, 1);
    assert.equal(minter.unverified(held, item), false);
    if (outcome === 'forget') minter.forget();
    await tick(outcome === 'expire' ? 900_000 : 1);
    await tick(3999);
    if (outcome === 'confirm') assert.equal(requests.length, 2);
    await tick(1);
    if (outcome === 'expire') assert.equal(minter.unverified(held, item), true);
    if (outcome !== 'confirm') {
      assert.equal(requests.length, 1);
      assert.equal(fake.ledger.items.length, 0);
      return;
    }
    assert.deepEqual(requests, [requests[0], requests[0], requests[0]]);
    assert.equal(minter.pump(held), true);
    assert.equal(fake.ledger.items.length, 1);
    assert.equal(held.player.inventory[0].ledger, fake.ledger.items[0]?.id);
  });
}
