import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, createFakeClock, createFakeServer, createFakeTimers, createMemoryStore, settle } from '../../test/backend-support.ts';
import type { FakeClock, FakeServer } from '../../test/backend-support.ts';
import { FAKE_TICKETS } from '../../test/fake-ledger.ts';
import type { FakeTicket } from '../../test/fake-ledger.ts';
import { must, worldIn } from '../../test/support.ts';
import { makeItem } from '../../sim/world/ledger.ts';
import type { ItemSource, LootTicket } from '../../sim/world/ledger.ts';
import type { World } from '../../sim/world/types.ts';
import type { KeyValueStore } from './backend.ts';
import { createLedgerApi } from './ledger-api.ts';
import { createMinter, MINTER } from './minter.ts';
import type { Minter } from './minter.ts';
import { serializeSyncRecord, SYNC_KEY } from './sync-record.ts';

const SERVER: string = 'http://localhost:8787';
const MONSTER: ItemSource = { kind: 'monster', monster: 'unfinished_brute', zone: 'hall_of_time' };
const MINUTE_MS: number = 60_000;

interface Page {
  readonly world: World;
  readonly minter: Minter;
}

interface Browser {
  readonly fake: FakeServer;
  readonly clock: FakeClock;
  readonly load: () => Promise<Page>;
}

async function pump(page: Page): Promise<void> {
  page.minter.pump(page.world);
  await settle();
  await settle();
  page.minter.pump(page.world);
}

async function browser(): Promise<Browser> {
  const clock: FakeClock = createFakeClock();
  const fake: FakeServer = createFakeServer(clock);
  const store: KeyValueStore = createMemoryStore();
  await fake.fetch(`${SERVER}/v1/guest`, { method: 'POST' });
  store.write(SYNC_KEY, serializeSyncRecord({ serverUrl: SERVER, accountId: 'account-1', token: 'token-1', revision: 0, updatedAt: null, savedAt: null, pending: false, overwriteCloud: false }));
  return {
    fake,
    clock,
    load: async (): Promise<Page> => {
      const world: World = worldIn(content, content.world.start, 3);
      world.ledger.waiting = [];
      const page: Page = { world, minter: createMinter({ serverUrl: SERVER, store, api: createLedgerApi(SERVER, fake.fetch, content), clock: clock.read, timers: createFakeTimers(clock).timers }) };
      await pump(page);
      return page;
    },
  };
}

async function find(page: Page, slots: readonly number[]): Promise<readonly (string | null)[]> {
  for (const slot of slots) page.world.player.inventory[slot] = must(makeItem(page.world, 1, null, null, MONSTER), 'item');
  await pump(page);
  return slots.map((slot: number): string | null => must(page.world.player.inventory[slot], `item ${slot}`).ledger);
}

function idsOf(page: Page): readonly number[] {
  return page.world.ledger.tickets.map((ticket: LootTicket): number => ticket.id);
}

void test('finds after a reload are confirmed, also once the tickets from before it have died', async (): Promise<void> => {
  const { fake, clock, load } = await browser();
  const before: Page = await load();
  clock.now += 12 * MINUTE_MS;
  const after: Page = await load();
  assert.deepEqual(idsOf(after), idsOf(before));
  assert.ok((await find(after, [0])).every((ledger: string | null): boolean => ledger !== null));
  clock.now += 3 * MINUTE_MS + 1;
  await pump(after);
  assert.ok((await find(after, [1, 2, 3, 4, 5, 6, 7, 8])).every((ledger: string | null): boolean => ledger !== null));
  assert.ok(fake.ledger.tickets.every((ticket: FakeTicket): boolean => ticket.state !== 'refused'));
  assert.equal(fake.ledger.items.length, 9);
});

void test('a second reload does not make old tickets young either', async (): Promise<void> => {
  const { clock, load } = await browser();
  const old: readonly number[] = idsOf(await load());
  clock.now += 7 * MINUTE_MS;
  await load();
  clock.now += 7 * MINUTE_MS;
  const last: Page = await load();
  assert.deepEqual(idsOf(last), old);
  clock.now += MINUTE_MS + MINTER.refillGapMs;
  await pump(last);
  assert.equal(last.world.ledger.tickets.length, FAKE_TICKETS.outstanding);
  assert.ok(idsOf(last).every((id: number): boolean => !old.includes(id)));
});

void test('coming back to a hero after playing another one keeps the age of the tickets', async (): Promise<void> => {
  const { clock, load } = await browser();
  const page: Page = await load();
  const old: readonly number[] = idsOf(page);
  clock.now += 10 * MINUTE_MS;
  page.minter.forget();
  const back: Page = { world: worldIn(content, content.world.start, 4), minter: page.minter };
  back.world.ledger.waiting = [];
  await pump(back);
  assert.deepEqual(idsOf(back), old);
  clock.now += 5 * MINUTE_MS;
  await pump(back);
  assert.ok(idsOf(back).length > 0 && idsOf(back).every((id: number): boolean => !old.includes(id)));
});
