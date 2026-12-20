import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeServer, createFakeTimers, createMemoryStore, settle } from '../../test/backend-support.ts';
import { must, worldIn } from '../../test/support.ts';
import { dropOnGround } from '../../sim/world/ground.ts';
import { pickUp } from '../../sim/world/finds.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import { createWorld } from '../../sim/world/create.ts';
import { readSave, toSave } from '../../sim/save.ts';
import { createLedgerApi, LEDGER_API } from './ledger-api.ts';
import { createMinter } from './minter.ts';
import type { Minter } from './minter.ts';
import { serializeSyncRecord, SYNC_KEY } from './sync-record.ts';

const SERVER: string = 'http://localhost:8787';

for (const result of ['minted', 'expired', 'different', 'buyback', 'refresh', 'offline']) {
  void test(`a saved reservation resumes by ticket on a new session: ${result}`, async (): Promise<void> => {
    const clock = createFakeClock();
    const timers = createFakeTimers(clock);
    const fake = createFakeServer(clock);
    const store = createMemoryStore();
    await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
    store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
    const held = worldIn(content, content.world.start, 3);
    held.ledger.waiting = [];
    const requests: unknown[] = [];
    const fetchFn = async (url: string, init: RequestInit): Promise<Response> => {
      if (!url.endsWith(LEDGER_API.mintPath)) return fake.fetch(url, init);
      requests.push(init.body);
      if (requests.length === 1) return Response.json({ error: { code: 'rate_limited' }, durable: true, retryAfterMs: 60_001 }, { status: 429 });
      if (result === 'refresh' && requests.length === 2) return Response.json({ error: { code: 'rate_limited' }, durable: true, retryAfterMs: 4000 }, { status: 429 });
      if (result === 'refresh') assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer token-2');
      if (result === 'offline' && requests.length === 2) return new Response(null, { status: 503 });
      if (result === 'expired') return Response.json({ error: { code: 'ticket_gone' } }, { status: 410 });
      return Response.json({ ticket, item: { ...item, level: result === 'different' ? 2 : item.level, id: 'itm_1234567890123456789012' } }, { status: 201 });
    };
    const start = (): Minter => createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fetchFn, content), clock: clock.read, timers: timers.timers });
    const first = start();
    first.pump(held);
    await settle();
    await settle();
    first.pump(held);
    const ticket = must(held.ledger.tickets[0], 'ticket').id;
    const base = must(content.player.startingItems[0], 'base');
    const item = must(makeItem(held, 1, base, 'common', { kind: 'start', base }), 'drop');
    const ground = result === 'minted' ? dropOnGround(held, held.player.pos, { kind: 'item', item }) : null;
    if (ground === null) held.player.inventory[0] = item;
    first.pump(held);
    await settle();
    await settle();
    assert.equal(first.pump(held), ground === null);
    if (ground !== null) pickUp(held, ground);
    const save = must(readSave(content, JSON.parse(JSON.stringify(toSave(held)))), 'save');
    assert.equal(save.inventory[0]?.pendingTicket, ticket);
    const gear = must(save.inventory[0], 'pending item');
    const repaired = must(readSave(content, { ...save, inventory: [{ ...gear, affixes: [null] }] }), 'repaired');
    assert.equal(repaired.inventory[0]?.pendingTicket, ticket);
    first.forget();
    clock.now += 86_400_000;
    const next = start();
    const restored = createWorld(content, { seed: 7, save });
    const vendor = must([...content.npcs.values()].find((npc) => npc.service === 'vendor'), 'vendor');
    if (result === 'buyback') {
      restored.player.inventory[0] = null;
      restored.vendors[vendor.id] = { stock: [], buyback: [gear], stale: false };
    }
    next.pump(restored);
    await settle();
    await settle();
    next.pump(restored);
    if (result === 'offline') {
      clock.now += 59_999;
      next.pump(restored);
      assert.equal(requests.length, 2);
      clock.now += 1;
      next.pump(restored);
      await settle();
      await settle();
    }
    if (result === 'refresh') {
      store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-2', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
      clock.now += 4000;
      next.pump(restored);
      next.pump(restored);
      await settle();
      await settle();
    }
    clock.now += 5000;
    next.pump(restored);
    assert.equal(requests.length, result === 'refresh' || result === 'offline' ? 3 : 2);
    assert.equal(requests[1], JSON.stringify({ ticket, resume: true }));
    const saved = must(result === 'buyback' ? toSave(restored).vendors[vendor.id]?.buyback[0] : toSave(restored).inventory[0], 'restored item');
    assert.equal(saved.ledger, result === 'minted' || result === 'buyback' || result === 'refresh' || result === 'offline' ? 'itm_1234567890123456789012' : null);
    assert.equal(saved.pendingTicket, undefined);
  });
}
